// tools/bridge/perf/meter.cs — reads the load of this PC with direct calls (2026-12-25, docs/current/sor/performance.md).
// Measured first: the usual ways (WMI, .NET counters) take 0.3-2.4 s of work for ONE reading; these calls take a few
// thousandths. Run by meter.ps1: one command per line in, one line of JSON out, waiting (no work at all) in between.
//   now <pid,pid,…>   the whole PC, and processor time / memory / start of the named processes
//   tree <pid>        every process started by that one, and by those
//   watch <ms>        processor time of every browser process, about every 60 ms (perf/tab.mjs)
// Nothing here writes, starts or stops anything. C# 5: that is the compiler Windows brings along.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class IconSplitterMeter {
  [DllImport("kernel32")] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
  [DllImport("kernel32")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32")] static extern bool GetProcessTimes(IntPtr h, out long made, out long ended, out long kernel, out long user);
  [DllImport("kernel32")] static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
  [StructLayout(LayoutKind.Sequential)] struct Memory { public uint size, load; public ulong total, free, a, b, c, d, e; }
  [DllImport("kernel32")] static extern bool GlobalMemoryStatusEx(ref Memory m);
  [StructLayout(LayoutKind.Sequential)] struct Counters { public uint size, faults; public UIntPtr a, b, c, d, e, f, g, h, own; }
  [DllImport("psapi")] static extern bool GetProcessMemoryInfo(IntPtr h, out Counters m, uint size);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Entry {
    public uint size, usage; public int pid; public IntPtr heap; public uint module, threads; public int parent, priority; public uint flags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string name; }
  [DllImport("kernel32")] static extern IntPtr CreateToolhelp32Snapshot(uint flags, int pid);
  [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr snap, ref Entry e);
  [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr snap, ref Entry e);

  // the NVIDIA driver's own library; without it the graphics numbers are left out
  [StructLayout(LayoutKind.Sequential)] struct CardMemory { public ulong total, free, used; }
  [StructLayout(LayoutKind.Sequential)] struct Sample { public ulong at; public ulong value; }
  [StructLayout(LayoutKind.Sequential)] struct Share { public uint pid; public ulong at; public uint sm, mem, enc, dec; }
  [DllImport("nvml")] static extern int nvmlInit_v2();
  [DllImport("nvml")] static extern int nvmlDeviceGetHandleByIndex_v2(uint i, out IntPtr card);
  [DllImport("nvml")] static extern int nvmlDeviceGetMemoryInfo(IntPtr card, out CardMemory m);
  [DllImport("nvml")] static extern int nvmlDeviceGetTemperature(IntPtr card, int sensor, out uint c);
  [DllImport("nvml")] static extern int nvmlDeviceGetPowerUsage(IntPtr card, out uint milliwatts);
  [DllImport("nvml")] static extern int nvmlDeviceGetSamples(IntPtr card, int kind, ulong since, out int type, ref uint n, [In, Out] Sample[] list);
  [DllImport("nvml")] static extern int nvmlDeviceGetProcessUtilization(IntPtr card, [In, Out] Share[] list, ref uint n, ulong since);

  [DllImport("pdh", CharSet = CharSet.Unicode)] static extern uint PdhOpenQueryW(string source, IntPtr user, out IntPtr query);
  [DllImport("pdh", CharSet = CharSet.Unicode)] static extern uint PdhAddEnglishCounterW(IntPtr query, string path, IntPtr user, out IntPtr counter);
  [DllImport("pdh")] static extern uint PdhCollectQueryData(IntPtr query);
  [DllImport("pdh", CharSet = CharSet.Unicode)] static extern uint PdhGetFormattedCounterArrayW(IntPtr counter, uint format, ref uint size, ref uint n, IntPtr buffer);

  static readonly string[] Browsers = { "chrome.exe", "msedge.exe", "brave.exe", "vivaldi.exe", "opera.exe", "chromium.exe" };
  static readonly Dictionary<int, IntPtr> open = new Dictionary<int, IntPtr>();
  static IntPtr card, query, idle, bytes, graphics;
  static bool noCard;
  static ulong cardSeen, shareSeen;

  static string Num(double v) { return v.ToString("0.##", CultureInfo.InvariantCulture); }

  static IntPtr Handle(int pid) {
    IntPtr h;
    if (!open.TryGetValue(pid, out h)) { h = OpenProcess(0x1000, false, pid); if (h != IntPtr.Zero) open[pid] = h; }
    return h;
  }
  static void Forget(HashSet<int> keep) {
    foreach (int pid in new List<int>(open.Keys)) if (!keep.Contains(pid)) { CloseHandle(open[pid]); open.Remove(pid); }
  }

  /** [pid, processor ms, own memory MB, started at (ms since 1970)] of a process that still runs. */
  static string One(int pid) {
    IntPtr h = Handle(pid); long made, ended, kernel, user; Counters m;
    if (h == IntPtr.Zero || !GetProcessTimes(h, out made, out ended, out kernel, out user) || ended != 0) return null;
    GetProcessMemoryInfo(h, out m, (uint)Marshal.SizeOf(typeof(Counters)));
    return "[" + pid + "," + (kernel + user) / 10000 + "," + (ulong)m.own / 1048576 + "," + (made / 10000 - 11644473600000L) + "]";
  }

  static List<KeyValuePair<string, double>> Values(IntPtr counter) {
    var list = new List<KeyValuePair<string, double>>(); uint size = 0, n = 0;
    PdhGetFormattedCounterArrayW(counter, 0x200, ref size, ref n, IntPtr.Zero);
    if (size == 0) return list;
    IntPtr b = Marshal.AllocHGlobal((int)size);
    try {
      if (PdhGetFormattedCounterArrayW(counter, 0x200, ref size, ref n, b) == 0)
        for (int i = 0; i < n; i++) list.Add(new KeyValuePair<string, double>(Marshal.PtrToStringUni(Marshal.ReadIntPtr(b, i * 24)), (double)Marshal.PtrToStructure(IntPtr.Add(b, i * 24 + 16), typeof(double))));
    } finally { Marshal.FreeHGlobal(b); }
    return list;
  }

  /** The busiest disk (percent), what all disks move (bytes a second), and the graphics memory of each process (MB). */
  static string Slow() {
    if (query == IntPtr.Zero) {
      PdhOpenQueryW(null, IntPtr.Zero, out query);
      PdhAddEnglishCounterW(query, "\\PhysicalDisk(*)\\% Idle Time", IntPtr.Zero, out idle);
      PdhAddEnglishCounterW(query, "\\PhysicalDisk(_Total)\\Disk Bytes/sec", IntPtr.Zero, out bytes);
      PdhAddEnglishCounterW(query, "\\GPU Process Memory(*)\\Dedicated Usage", IntPtr.Zero, out graphics);
    }
    PdhCollectQueryData(query);
    double busy = -1, moved = 0;
    foreach (var v in Values(idle)) if (v.Key != "_Total") busy = Math.Max(busy, 100 - Math.Min(100, v.Value));
    foreach (var v in Values(bytes)) moved = v.Value;
    var s = new StringBuilder("\"disk\":" + (busy < 0 ? "null" : "[" + Num(busy) + "," + Num(moved) + "]") + ",\"graphicsMb\":[");
    bool first = true;
    foreach (var v in Values(graphics)) {
      string[] part = v.Key.Split('_'); int pid;
      if (v.Value < 1048576 || part.Length < 2 || !int.TryParse(part[1], out pid)) continue;
      s.Append(first ? "[" : ",[").Append(pid).Append(',').Append(Num(v.Value / 1048576)).Append(']'); first = false;
    }
    return s.Append(']').ToString();
  }

  static bool Card() {
    if (card != IntPtr.Zero) return true;
    if (noCard) return false;
    try { if (nvmlInit_v2() == 0 && nvmlDeviceGetHandleByIndex_v2(0, out card) == 0) return true; } catch (DllNotFoundException) { } catch (EntryPointNotFoundException) { }
    card = IntPtr.Zero; noCard = true; return false;
  }

  /** The card's load since the last reading (every sample the driver kept, not one moment). */
  static double CardLoad() {
    int type; uint n = 0; double sum = 0;
    if (nvmlDeviceGetSamples(card, 1, cardSeen, out type, ref n, null) != 0 || n == 0) return -1;
    var list = new Sample[n];
    if (nvmlDeviceGetSamples(card, 1, cardSeen, out type, ref n, list) != 0 || n == 0) return -1;
    for (int i = 0; i < n; i++) { sum += (uint)list[i].value; cardSeen = Math.Max(cardSeen, list[i].at); }
    return sum / n;
  }

  /** The card's load of each process: [pid, percent]. */
  static string Shares() {
    uint n = 0; nvmlDeviceGetProcessUtilization(card, null, ref n, shareSeen);
    var list = new Share[Math.Max(1, n)]; var sum = new Dictionary<uint, double>(); var count = new Dictionary<uint, int>();
    if (n > 0 && nvmlDeviceGetProcessUtilization(card, list, ref n, shareSeen) == 0)
      for (int i = 0; i < n; i++) {
        uint p = list[i].pid; shareSeen = Math.Max(shareSeen, list[i].at); if (p == 0 || list[i].sm > 100) continue;
        double had; int c; sum.TryGetValue(p, out had); count.TryGetValue(p, out c); sum[p] = had + list[i].sm; count[p] = c + 1;
      }
    var s = new StringBuilder("["); bool first = true;
    foreach (var k in sum) { s.Append(first ? "[" : ",[").Append(k.Key).Append(',').Append(Num(k.Value / count[k.Key])).Append(']'); first = false; }
    return s.Append(']').ToString();
  }

  static string Graphics() {
    if (!Card()) return "null";
    CardMemory m; uint c, w; double load = CardLoad();
    nvmlDeviceGetMemoryInfo(card, out m); bool warm = nvmlDeviceGetTemperature(card, 0, out c) == 0, power = nvmlDeviceGetPowerUsage(card, out w) == 0;
    return "{\"load\":" + (load < 0 ? "null" : Num(load)) + ",\"usedMb\":" + m.used / 1048576 + ",\"totalMb\":" + m.total / 1048576
      + ",\"celsius\":" + (warm ? c.ToString() : "null") + ",\"watts\":" + (power ? Num(w / 1000.0) : "null") + ",\"shares\":" + Shares() + "}";
  }

  static string Now(string pids) {
    long idleT, kernel, user; GetSystemTimes(out idleT, out kernel, out user); // kernel time holds the idle time
    var m = new Memory(); m.size = (uint)Marshal.SizeOf(typeof(Memory)); GlobalMemoryStatusEx(ref m);
    var keep = new HashSet<int>(); var s = new StringBuilder(); bool first = true;
    foreach (string p in pids.Split(new[] { ',' }, StringSplitOptions.RemoveEmptyEntries)) {
      int pid; if (!int.TryParse(p, out pid)) continue;
      string one = One(pid); if (one == null) continue;
      keep.Add(pid); s.Append(first ? "" : ",").Append(one); first = false;
    }
    Forget(keep);
    return "{\"cpu\":[" + (kernel + user - idleT) / 10000 + "," + (kernel + user) / 10000 + "],\"ramMb\":[" + (m.total - m.free) / 1048576 + "," + m.total / 1048576 + "],\"gpu\":" + Graphics() + "," + Slow() + ",\"processes\":[" + s + "]}";
  }

  static List<Entry> All() {
    var list = new List<Entry>(); IntPtr snap = CreateToolhelp32Snapshot(2, 0); var e = new Entry(); e.size = (uint)Marshal.SizeOf(typeof(Entry));
    if (snap == new IntPtr(-1)) return list;
    try { if (Process32FirstW(snap, ref e)) do list.Add(e); while (Process32NextW(snap, ref e)); } finally { CloseHandle(snap); }
    return list;
  }

  static string Tree(int root) {
    var all = All(); var of = new HashSet<int> { root }; bool more = true;
    while (more) { more = false; foreach (var e in all) if (e.pid != 0 && of.Contains(e.parent) && of.Add(e.pid)) more = true; }
    return "{\"pids\":[" + string.Join(",", of) + "]}";
  }

  static string Watch(int ms) {
    var pids = new List<int>(); var parents = new List<int>(); var hs = new List<IntPtr>(); var rows = new StringBuilder();
    foreach (var e in All()) {
      if (Array.IndexOf(Browsers, e.name.ToLowerInvariant()) < 0) continue;
      IntPtr h = OpenProcess(0x1000, false, e.pid); if (h == IntPtr.Zero) continue;
      pids.Add(e.pid); parents.Add(e.parent); hs.Add(h);
    }
    try {
      for (DateTime end = DateTime.UtcNow.AddMilliseconds(Math.Min(ms, 10000)); pids.Count > 0 && DateTime.UtcNow < end; Thread.Sleep(50)) {
        rows.Append(rows.Length == 0 ? "[" : ",[").Append((DateTime.UtcNow.Ticks - 621355968000000000L) / 10000);
        foreach (IntPtr h in hs) { long a, b, k, u; GetProcessTimes(h, out a, out b, out k, out u); rows.Append(',').Append((k + u) / 10000); }
        rows.Append(']');
      }
    } finally { foreach (IntPtr h in hs) CloseHandle(h); }
    return "{\"pids\":[" + string.Join(",", pids) + "],\"parents\":[" + string.Join(",", parents) + "],\"rows\":[" + rows + "]}";
  }

  static string Answer(string line) {
    string[] part = line.Trim().Split(new[] { ' ' }, 2); string rest = part.Length > 1 ? part[1] : "";
    if (part[0] == "now") return Now(rest);
    if (part[0] == "tree") return Tree(int.Parse(rest));
    if (part[0] == "watch") return Watch(int.Parse(rest));
    return "{\"error\":\"unknown command\"}";
  }

  /** Until the helper closes the line (also when it is gone: then ReadLine answers null). */
  public static void Serve() {
    var o = new System.IO.StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)); o.AutoFlush = true; o.WriteLine("{\"ready\":true}");
    for (string line = Console.In.ReadLine(); line != null; line = Console.In.ReadLine()) {
      string answer; try { answer = Answer(line); } catch (Exception e) { answer = "{\"error\":\"" + e.GetType().Name + "\"}"; }
      o.WriteLine(answer);
    }
  }
}

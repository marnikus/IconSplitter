# ocr.ps1 - reads the text of a picture with the recognizer that is part of Windows 10/11
# (Windows.Media.Ocr): on this computer, without a network or a key. One process for a whole
# run: a line in ("<id> <how much to enlarge it> <png as base64>"), a line of JSON out
# ({ id, lines } in the pixels of the enlarged picture, or { id, error }). It ends when its input is closed. Started by ocr.mjs.
$ErrorActionPreference = 'Stop'
$out = [Console]::Out
Add-Type -AssemblyName System.Runtime.WindowsRuntime
foreach ($name in 'Windows.Media.Ocr.OcrEngine', 'Windows.Media.Ocr.OcrResult', 'Windows.Graphics.Imaging.BitmapDecoder', 'Windows.Graphics.Imaging.SoftwareBitmap',
  'Windows.Graphics.Imaging.BitmapTransform', 'Windows.Storage.Streams.InMemoryRandomAccessStream', 'Windows.Storage.Streams.DataWriter', 'Windows.Globalization.Language') {
  $null = [Type]::GetType("$name, Windows.Foundation, ContentType=WindowsRuntime")
}
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Wait-Op($operation, [Type]$type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
  $task.Wait()
  $task.Result
}

function Open-Picture([byte[]]$bytes) {
  $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
  $writer = New-Object Windows.Storage.Streams.DataWriter $stream
  $writer.WriteBytes($bytes)
  $null = Wait-Op ($writer.StoreAsync()) ([uint32])
  $stream.Seek(0)
  Wait-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
}

# The lines whose middle lies between two heights; a little more than that is looked at.
# Shapes on a picture can make the recognizer take the whole for tilted, and then it misses
# words and misplaces the rest. A web page is never tilted: it is read again in halves.
$spare = 60; $least = 240
function Read-Strip($decoder, [double]$scale, [int]$top, [int]$bottom) {
  $wide = [int][Math]::Round($decoder.PixelWidth * $scale); $tall = [int][Math]::Round($decoder.PixelHeight * $scale)
  $from = [Math]::Max(0, $top - $spare); $to = [Math]::Min($tall, $bottom + $spare)
  $bounds = New-Object Windows.Graphics.Imaging.BitmapBounds
  $bounds.X = 0; $bounds.Y = $from; $bounds.Width = $wide; $bounds.Height = $to - $from
  $transform = New-Object Windows.Graphics.Imaging.BitmapTransform
  $transform.ScaledWidth = $wide; $transform.ScaledHeight = $tall; $transform.InterpolationMode = 'Cubic'
  $transform.Bounds = $bounds
  $bitmap = Wait-Op ($decoder.GetSoftwareBitmapAsync('Bgra8', 'Ignore', $transform, 'IgnoreExifOrientation', 'DoNotColorManage')) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $result = Wait-Op ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
  $bitmap.Dispose()
  if ([Math]::Abs([double]$result.TextAngle) -gt 0.2 -and $bottom - $top -gt $least) {
    $middle = [int](($top + $bottom) / 2)
    Read-Strip $decoder $scale $top $middle
    Read-Strip $decoder $scale $middle $bottom
    return
  }
  foreach ($line in $result.Lines) {
    $words = foreach ($word in $line.Words) {
      $box = $word.BoundingRect
      @{ t = $word.Text; b = @([Math]::Round($box.X, 1), [Math]::Round($box.Y + $from, 1), [Math]::Round($box.Width, 1), [Math]::Round($box.Height, 1)) }
    }
    $first = @($words)[0].b
    $at = $first[1] + $first[3] / 2
    if ($at -ge $top - 3 -and $at -le $bottom + 3) { , @($words) }
  }
}

# The console's code page would turn a sign like the three dots of a menu into a control sign.
function Write-Answer($answer) {
  $json = ConvertTo-Json $answer -Depth 6 -Compress
  $out.WriteLine([regex]::Replace($json, '[^\x20-\x7E]', { param($sign) '\u{0:x4}' -f [int][char]$sign.Value }))
}

$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language 'en-US'))
if ($null -eq $engine) { $out.WriteLine('{"id":0,"error":"no-english"}'); exit 1 }
$out.WriteLine('{"id":0,"max":' + [Windows.Media.Ocr.OcrEngine]::MaxImageDimension + '}')
$reader = New-Object System.IO.StreamReader ([Console]::OpenStandardInput()), ([Text.Encoding]::ASCII), $false, 1048576
while ($null -ne ($text = $reader.ReadLine())) {
  $id = 0
  try {
    $parts = $text.Split(' ')
    $id = [int]$parts[0]
    $scale = [double]$parts[1]
    $decoder = Open-Picture ([Convert]::FromBase64String($parts[2]))
    Write-Answer @{ id = $id; lines = @(Read-Strip $decoder $scale 0 ([int][Math]::Round($decoder.PixelHeight * $scale))) }
  } catch {
    Write-Answer @{ id = $id; error = [string]$_.Exception.GetBaseException().Message }
  }
}

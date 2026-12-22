import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'

const IDLE_LIMIT = 60_000
const ANSWER_LIMIT = 12_000

const SCRIPT = String.raw`
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$ErrorActionPreference = 'Stop'
$manager = $null
$lastKey = ''
$lastCover = ''
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation${'`'}1' })[0]
  function Wait-Async($operation, $type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
    if (-not $task.Wait(4000)) { throw 'timeout' }
    $task.Result
  }
  $managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
  $propertiesType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
  $streamType = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $manager = Wait-Async ($managerType::RequestAsync()) $managerType
} catch { }

function Read-Media {
  if (-not $manager) { return $null }
  $session = $manager.GetCurrentSession()
  if (-not $session) { return $null }
  $properties = Wait-Async ($session.TryGetMediaPropertiesAsync()) $propertiesType
  if (-not $properties.Title) { return $null }
  $key = $properties.Title + '|' + $properties.Artist
  if ($key -ne $script:lastKey) {
    $script:lastKey = $key
    $script:lastCover = ''
  }
  if (-not $script:lastCover -and $properties.Thumbnail) {
    try {
      $stream = Wait-Async ($properties.Thumbnail.OpenReadAsync()) $streamType
      $reader = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
      $memory = New-Object System.IO.MemoryStream
      $reader.CopyTo($memory)
      $script:lastCover = [Convert]::ToBase64String($memory.ToArray())
      $reader.Dispose()
    } catch { }
  }
  @{ playing = "$($session.GetPlaybackInfo().PlaybackStatus)" -eq 'Playing'; title = $properties.Title; artist = "$($properties.Artist)"; cover = $script:lastCover }
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
  $answer = $null
  try {
    if ($line -eq 'media') { $answer = Read-Media }
    elseif ($line -eq 'brightness') { $answer = [int](Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Select-Object -First 1).CurrentBrightness }
    elseif ($line -like 'brightness *') {
      $level = [byte]$line.Substring(11)
      Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]1; Brightness = $level } | Out-Null
    }
    elseif ($line -eq 'league') { $answer = "$((Get-CimInstance Win32_Process -Filter "Name = 'LeagueClientUx.exe'" | Select-Object -First 1).CommandLine)" }
  } catch { $answer = $null }
  [Console]::Out.WriteLine((ConvertTo-Json @{ r = $answer } -Compress))
}
`

export class Helper {
  private child?: ChildProcessWithoutNullStreams
  private waiting: ((answer: unknown) => void)[] = []
  private idle?: ReturnType<typeof setTimeout>

  async ask<T>(line: string): Promise<T> {
    const child = (this.child ??= this.start())
    clearTimeout(this.idle)
    this.idle = setTimeout(() => this.stop(), IDLE_LIMIT)
    return new Promise<T>((resolve) => {
      const timer = setTimeout(() => this.stop(), ANSWER_LIMIT)
      this.waiting.push((answer) => {
        clearTimeout(timer)
        resolve(answer as T)
      })
      child.stdin.write(`${line}\n`)
    })
  }

  private start(): ChildProcessWithoutNullStreams {
    const encoded = Buffer.from(SCRIPT, 'utf16le').toString('base64')
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], { windowsHide: true })
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (this.child === child) this.waiting.shift()?.((JSON.parse(line) as { r: unknown }).r)
    })
    child.stdin.on('error', () => this.stop())
    child.on('error', () => this.stop())
    child.on('exit', () => this.child === child && this.stop())
    return child
  }

  private stop() {
    const { child, waiting } = this
    this.child = undefined
    this.waiting = []
    child?.kill()
    for (const resolve of waiting) resolve(null)
  }
}

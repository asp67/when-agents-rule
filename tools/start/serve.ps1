# Serves WAR from its own folder with what Windows brings along: no Node, no Python, no
# administrator. start-windows.cmd runs it. The same rules as serve.cjs: this computer
# only, nothing outside the folder, no hidden folders.
param([int]$Port = 8088, [switch]$NoOpen)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..')).TrimEnd('\')
$url = "http://localhost:$Port/"
$mime = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
    '.json' = 'application/json; charset=utf-8'; '.jsonl' = 'application/x-ndjson; charset=utf-8'; '.md' = 'text/markdown; charset=utf-8'
    '.txt' = 'text/plain; charset=utf-8'; '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.webp' = 'image/webp'
    '.gif' = 'image/gif'; '.ico' = 'image/x-icon'; '.mp4' = 'video/mp4'; '.webm' = 'video/webm' }

function Open-Game { if (-not $NoOpen) { Start-Process $url } }

# Somebody on this port already? Asked first: Windows would let both have it.
$busy = New-Object Net.Sockets.TcpClient
try { $busy.Connect('127.0.0.1', $Port) } catch { }
if ($busy.Connected) {
    $busy.Close(); $page = ''
    try { $page = (New-Object Net.WebClient).DownloadString($url) } catch { }
    if ($page -match '<title>When Agents Rule') { Write-Host 'WAR is already running in another window. Opening it in your browser.'; Open-Game; exit 0 }
    Write-Host "Another program is using port $Port. Close it, then start WAR again."; exit 1
}

# A folder inside that is only a link to somewhere else is not followed. Asked once per folder.
$plain = @{}
function Test-Plain([string]$path) {
    if ($path.Length -le $root.Length) { return $true }
    if (-not $plain.ContainsKey($path)) { $plain[$path] = (-not (Get-Item -LiteralPath $path -Force).LinkType) -and (Test-Plain ([IO.Path]::GetDirectoryName($path))) }
    return $plain[$path]
}
# The file behind an address, or nothing. A colon names a stream and ~1 the short name of a
# folder on Windows: both are second names for something, so neither is taken.
function Find-File([string]$address) {
    $rel = [Uri]::UnescapeDataString($address).Replace('\', '/').TrimStart('/')
    if (-not $rel) { $rel = 'index.html' }
    if ($rel -match '[:*?"<>|~\x00-\x1f]' -or $rel -match '(^|/)\.') { return $null }
    $file = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $rel.Replace('/', '\')))
    if (-not $file.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase) -or -not [IO.File]::Exists($file) -or -not (Test-Plain $file)) { return $null }
    return $file
}

$web = New-Object Net.HttpListener
$web.Prefixes.Add($url)      # by this name Windows lets it run without an administrator, and answers no other name
try { $web.Start() } catch { Write-Host "WAR could not start on port ${Port}: $($_.Exception.Message)"; exit 1 }
Write-Host ''
Write-Host "  WAR is running at $url"
Write-Host '  Keep this window open while you play. Close it to stop WAR.'
Write-Host ''
Open-Game
while ($web.IsListening) {
    $wait = $web.BeginGetContext($null, $null)
    while (-not $wait.AsyncWaitHandle.WaitOne(300)) { }      # short waits, so that Ctrl+C gets through
    $c = $web.EndGetContext($wait); $answer = $c.Response
    try {
        $answer.StatusCode = 404
        $file = $null
        # Windows listens on every address and goes by the name alone; whoever asks from another device is turned away here.
        if (-not [Net.IPAddress]::IsLoopback($c.Request.RemoteEndPoint.Address)) { $answer.StatusCode = 403 }
        elseif ('GET', 'HEAD' -contains $c.Request.HttpMethod) { $file = Find-File $c.Request.Url.AbsolutePath }
        else { $answer.StatusCode = 405 }
        if ($file) {
            $bytes = [IO.File]::ReadAllBytes($file)
            $type = $mime[[IO.Path]::GetExtension($file).ToLowerInvariant()]; if (-not $type) { $type = 'application/octet-stream' }
            $answer.StatusCode = 200; $answer.ContentType = $type; $answer.ContentLength64 = $bytes.Length
            $answer.Headers['Cache-Control'] = 'no-cache'; $answer.Headers['X-Content-Type-Options'] = 'nosniff'
            if ($c.Request.HttpMethod -eq 'GET') { $answer.OutputStream.Write($bytes, 0, $bytes.Length) }
        }
    } catch { }      # the browser went away in the middle: on to the next
    finally { try { $answer.Close() } catch { } }
}

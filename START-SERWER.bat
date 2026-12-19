@echo off
title TURNIEJ WIEDZY - Lokalny Serwer (Kamera + Mikrofon + Online)
echo ============================================================
echo   TURNIEJ WIEDZY - Uruchamianie lokalnego serwera na :8766
echo   Nie zamykaj tego okna podczas trwania turnieju!
echo ============================================================
start "" "http://localhost:8766/"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$root = '%~dp0'.TrimEnd('\'); $listener = New-Object System.Net.HttpListener; $listener.Prefixes.Add('http://localhost:8766/'); $listener.Start(); Write-Host 'Serwer dziala na http://localhost:8766/ (Ctrl+C aby zamknac)' -ForegroundColor Green; while ($listener.IsListening) { $ctx = $listener.GetContext(); $rel = $ctx.Request.Url.LocalPath.TrimStart('/'); if (-not $rel) { $rel = 'index.html' }; $path = Join-Path $root $rel; if (Test-Path $path -PathType Leaf) { $ext = [IO.Path]::GetExtension($path).ToLower(); $mime = switch ($ext) { '.html' { 'text/html; charset=utf-8' } '.css' { 'text/css; charset=utf-8' } '.js' { 'application/javascript; charset=utf-8' } '.png' { 'image/png' } '.jpg' { 'image/jpeg' } '.jpeg' { 'image/jpeg' } '.webp' { 'image/webp' } '.gif' { 'image/gif' } '.mp4' { 'video/mp4' } '.webm' { 'video/webm' } '.mp3' { 'audio/mpeg' } '.ogg' { 'audio/ogg' } '.wav' { 'audio/wav' } default { 'application/octet-stream' } }; $ctx.Response.ContentType = $mime; $bytes = [IO.File]::ReadAllBytes($path); $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length) } else { $ctx.Response.StatusCode = 404 }; $ctx.Response.Close() }"
pause

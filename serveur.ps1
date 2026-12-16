# GUIDE DE SURVIE : mini-serveur local (aucune connexion Internet) + IA locale si présente.
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Split-Path -Parent $MyInvocation.MyCommand.Path))
$ia = $null
$llama = Join-Path $root 'ia\llamafile.exe'
$model = Get-ChildItem (Join-Path $root 'ia') -Filter *.gguf -ErrorAction SilentlyContinue | Select-Object -First 1
if ((Test-Path $llama) -and $model) {
  Write-Host "Demarrage de l'IA locale : $($model.Name)"
  $ia = Start-Process -FilePath $llama -ArgumentList @('--server', '--gpu', 'disable', '-c', '8192', '--host', '127.0.0.1', '--port', '8080', '-m', "`"$($model.FullName)`"") -WindowStyle Minimized -PassThru
}
$types = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.json' = 'application/json'; '.png' = 'image/png';
  '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.webp' = 'image/webp'; '.svg' = 'image/svg+xml'; '.css' = 'text/css'; '.txt' = 'text/plain; charset=utf-8'; '.webmanifest' = 'application/manifest+json' }
$l = $null
foreach ($port in 47777..47787) {
  try { $l = New-Object System.Net.HttpListener; $l.Prefixes.Add("http://localhost:$port/"); $l.Start(); break } catch { $l = $null }
}
if (-not $l) { throw 'Aucun port libre entre 47777 et 47787' }
Write-Host "GUIDE DE SURVIE ouvert sur http://localhost:$port/  (fermer cette fenetre pour quitter)"
Start-Process "http://localhost:$port/"
try {
  while ($l.IsListening) {
    $ctx = $l.GetContext()
    $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart('/'))
    if (-not $rel) { $rel = 'index.html' }
    $f = [IO.Path]::GetFullPath((Join-Path $root $rel))
    if ($f.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $f -PathType Leaf)) {
      $b = [IO.File]::ReadAllBytes($f)
      $t = $types[[IO.Path]::GetExtension($f).ToLower()]
      if ($t) { $ctx.Response.ContentType = $t }
      $ctx.Response.ContentLength64 = $b.Length
      $ctx.Response.OutputStream.Write($b, 0, $b.Length)
    } else { $ctx.Response.StatusCode = 404 }
    $ctx.Response.Close()
  }
} finally {
  $l.Stop()
  if ($ia -and -not $ia.HasExited) { Stop-Process -Id $ia.Id -Force }
}

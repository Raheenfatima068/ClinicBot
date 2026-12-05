$ErrorActionPreference = "Stop"
$utf8 = New-Object System.Text.UTF8Encoding($false)
$import = 'import Logo from "@/components/Logo";'

New-Item -ItemType Directory -Force -Path ..\backups | Out-Null

$authBlock  = '<div className="flex items-center gap-3">\s*<div className="[^"]*h-12 w-12[^"]*">\s*C\s*</div>\s*<div>\s*<h1[^>]*>\s*ClinicBot\s*</h1>\s*<p[^>]*>\s*Clinical Intake Agent\s*</p>\s*</div>\s*</div>'
$adminBlock = '<div className="flex h-10 w-10 items-center justify-center rounded-xl bg-\[#082F49\][^"]*">\s*C\s*</div>'
$sideBlock  = '<div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-\[#38D6D0\][^"]*">\s*C\s*</div>\s*<div className="ml-3">\s*<h1[^>]*>\s*ClinicBot\s*</h1>\s*<p[^>]*>\s*CLINICAL INTAKE AGENT\s*</p>\s*</div>'

$jobs = @(
  @{ File = 'src\app\patient\login\page.tsx';    Pattern = $authBlock;  With = '<Logo size={48} light subtitle="Clinical Intake Agent" />' },
  @{ File = 'src\app\patient\register\page.tsx'; Pattern = $authBlock;  With = '<Logo size={48} light subtitle="Clinical Intake Agent" />' },
  @{ File = 'src\app\patient\page.tsx';          Pattern = $authBlock;  With = '<Logo size={48} subtitle="Clinical Intake Agent" />' },
  @{ File = 'src\app\admin\page.tsx';            Pattern = $adminBlock; With = '<div className="lg:hidden"><Logo size={38} showText={false} /></div>' },
  @{ File = 'src\app\doctor\dashboard\page.tsx'; Pattern = $sideBlock;  With = '<Logo size={46} light subtitle="CLINICAL INTAKE AGENT" />' }
)

foreach ($j in $jobs) {
  if (-not (Test-Path $j.File)) {
    Write-Host "NOT FOUND: $($j.File)" -ForegroundColor Red
    continue
  }

  $full = (Resolve-Path $j.File).Path
  $text = [System.IO.File]::ReadAllText($full)

  $rx  = New-Object System.Text.RegularExpressions.Regex($j.Pattern, [System.Text.RegularExpressions.RegexOptions]::Singleline)
  $new = $rx.Replace($text, $j.With, 1)

  if ($new -eq $text) {
    Write-Host "Block not found (no change): $($j.File)" -ForegroundColor Yellow
    continue
  }

  $stamp = Get-Date -Format 'HHmmss'
  Copy-Item $full ("..\backups\" + (Split-Path $j.File -Leaf) + "." + $stamp + ".bak")

  if (-not $new.Contains($import)) {
    $useClient = New-Object System.Text.RegularExpressions.Regex('^(\s*["'']use client["''];?[^\r\n]*\r?\n)')
    if ($useClient.IsMatch($new)) {
      $new = $useClient.Replace($new, ('$1' + $import + "`r`n"), 1)
    } else {
      $new = $import + "`r`n" + $new
    }
  }

  [System.IO.File]::WriteAllText($full, $new, $utf8)
  Write-Host "Updated: $($j.File)" -ForegroundColor Green
}
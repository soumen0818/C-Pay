# Render the single stroked SVG path with Windows Presentation Foundation.
Add-Type -AssemblyName PresentationCore
$ErrorActionPreference = 'Stop'
[xml]$master = Get-Content -Raw (Join-Path $PSScriptRoot 'logo-master.svg')
$path = $master.svg.path
$geometry = [Windows.Media.Geometry]::Parse($path.d)
$x, $y, $width, $height = [double[]]($master.svg.viewBox -split ' ')
$blue = [Windows.Media.BrushConverter]::new().ConvertFromString('#2563EB')
$assets = Join-Path $PSScriptRoot '../../App/assets'

function Export-BrandAsset($name, $size, $scale, $brush, $opaque) {
    $pen = [Windows.Media.Pen]::new($brush, [double]$path.'stroke-width')
    $pen.StartLineCap = 'Round'
    $pen.EndLineCap = 'Round'
    $pen.LineJoin = 'Round'
    $visual = [Windows.Media.DrawingVisual]::new()
    $drawing = $visual.RenderOpen()
    if ($opaque) {
        $drawing.DrawRectangle($blue, $null, [Windows.Rect]::new(0, 0, $size, $size))
    }
    $factor = $size * $scale / $width
    $dx = $size / 2 - ($x + $width / 2) * $factor
    $dy = $size / 2 - ($y + $height / 2) * $factor
    $drawing.PushTransform([Windows.Media.MatrixTransform]::new($factor, 0, 0, $factor, $dx, $dy))
    $drawing.DrawGeometry($null, $pen, $geometry)
    $drawing.Pop()
    $drawing.Close()
    $bitmap = [Windows.Media.Imaging.RenderTargetBitmap]::new(
        $size, $size, 96, 96, [Windows.Media.PixelFormats]::Pbgra32)
    $bitmap.Render($visual)
    if ($opaque) {
        $bitmap = [Windows.Media.Imaging.FormatConvertedBitmap]::new(
            $bitmap, [Windows.Media.PixelFormats]::Bgr24, $null, 0)
    }
    $encoder = [Windows.Media.Imaging.PngBitmapEncoder]::new()
    $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
    $stream = [IO.File]::Create((Join-Path $assets "$name.png"))
    try { $encoder.Save($stream) } finally { $stream.Dispose() }
}

$white = [Windows.Media.Brushes]::White
Export-BrandAsset icon 1024 0.86 $white $true
Export-BrandAsset adaptive-icon 1024 0.60 $white $false
Export-BrandAsset monochrome-icon 1024 0.60 ([Windows.Media.Brushes]::Black) $false
Export-BrandAsset splash-icon 1024 0.72 $white $false
Export-BrandAsset favicon 48 1 $white $true

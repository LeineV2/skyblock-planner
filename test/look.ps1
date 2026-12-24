# Temporary. look.ps1 wall | shot <name>
param($what, $name)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$area = [Windows.Forms.Screen]::PrimaryScreen.Bounds
if ($what -eq 'wall') {
  $image = New-Object Drawing.Bitmap $area.Width, $area.Height
  $g = [Drawing.Graphics]::FromImage($image)
  $brush = New-Object Drawing.Drawing2D.LinearGradientBrush $area, ([Drawing.Color]::FromArgb(30, 180, 190)), ([Drawing.Color]::FromArgb(230, 90, 110)), 45
  $g.FillRectangle($brush, $area)
  $g.FillEllipse([Drawing.Brushes]::Gold, 560, 60, 220, 220)
  $g.FillPolygon([Drawing.Brushes]::White, @((New-Object Drawing.Point 420, 380), (New-Object Drawing.Point 560, 640), (New-Object Drawing.Point 280, 640)))
  $font = New-Object Drawing.Font 'Arial', 30
  for ($y = 10; $y -lt $area.Height; $y += 90) { $g.DrawString('WALLPAPER wallpaper WALLPAPER wallpaper', $font, [Drawing.Brushes]::MidnightBlue, 10, $y) }
  $form = New-Object Windows.Forms.Form
  $form.FormBorderStyle = 'None'; $form.StartPosition = 'Manual'; $form.Bounds = $area; $form.BackgroundImage = $image
  $form.Add_Shown({ [Console]::Out.WriteLine('shown'); [Console]::Out.Flush() })
  [Windows.Forms.Application]::Run($form)
} else {
  $image = New-Object Drawing.Bitmap $area.Width, $area.Height
  [Drawing.Graphics]::FromImage($image).CopyFromScreen(0, 0, 0, 0, $image.Size)
  $codec = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
  $quality = New-Object Drawing.Imaging.EncoderParameters 1
  $quality.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), ([long]70)
  $stream = New-Object IO.MemoryStream
  $image.Save($stream, $codec, $quality)
  $text = [Convert]::ToBase64String($stream.ToArray())
  for ($i = 0; $i -lt $text.Length; $i += 3000) { "SHOT $name " + $text.Substring($i, [Math]::Min(3000, $text.Length - $i)) }
}

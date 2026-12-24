param($mode)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$form = New-Object Windows.Forms.Form
$form.FormBorderStyle = 'None'
$form.StartPosition = 'Manual'
$form.Bounds = [Windows.Forms.Screen]::PrimaryScreen.Bounds
$form.BackColor = [Drawing.Color]::FromArgb(0, 255, 0)
$form.Add_Shown({
  if ($mode -eq 'focus') { $form.Activate() }
  [Console]::Out.WriteLine('shown')
  [Console]::Out.Flush()
})
[Windows.Forms.Application]::Run($form)

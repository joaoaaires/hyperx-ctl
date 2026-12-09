; Removes the "start with Windows" entry written by app.setLoginItemSettings (name: "hyperx-ctl Desktop").
!macro customUnInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "hyperx-ctl Desktop"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "hyperx-ctl Desktop"
!macroend

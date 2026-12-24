; Versions up to 9.0 ran on Electron and were installed somewhere else. This removes that program, so that
; there are not two planners. It leaves its saved data alone: the new app takes that over (src/import.rs).
!macro NSIS_HOOK_POSTINSTALL
  StrCpy $R8 "$LOCALAPPDATA\Programs\skyblock-planner"
  ${If} ${FileExists} "$R8\Uninstall SkyBlock Planner.exe"
    ; With _?= the uninstaller runs from its own folder, so that ExecWait really waits for it.
    ExecWait '"$R8\Uninstall SkyBlock Planner.exe" /S /currentuser _?=$R8'
    Delete "$R8\Uninstall SkyBlock Planner.exe"
    RMDir "$R8"
    ; That also removed the shortcuts, which have the same names as the new ones.
    CreateShortCut "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    CreateShortCut "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
  ${EndIf}
!macroend

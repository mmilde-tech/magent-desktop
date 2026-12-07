; Suggest E:\Program Files\magent-desktop when that drive exists (user can still change path).
!macro customInit
  StrCpy $INSTDIR "E:\Program Files\magent-desktop"
!macroend

; Shortcuts must use icons embedded in mAgent.exe (patched in afterPack), not a sidecar .ico file.
!macro customInstall
  SetShellVarContext all
  StrCpy $0 "$INSTDIR\mAgent.exe"
  CreateShortCut "$DESKTOP\mAgent Desktop.lnk" "$0" "" "$0" 0
  CreateDirectory "$SMPROGRAMS\mAgent Desktop"
  CreateShortCut "$SMPROGRAMS\mAgent Desktop\mAgent Desktop.lnk" "$0" "" "$0" 0
  ; Refresh shell icon cache after replacing shortcuts (stale Electron atom otherwise).
  System::Call 'shell32.dll::SHChangeNotify(i, i, i, i) v (0x08000000, 0, 0, 0)'
!macroend
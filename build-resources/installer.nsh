; Custom NSIS install steps for SmartGenX.
; Pre-authorize the app through Windows Firewall during (elevated) install so the
; runtime "Windows Firewall is blocking this app" prompt never appears, while
; still allowing teacher devices to reach the Admin server on the school LAN.

!macro customInstall
  DetailPrint "Allowing SmartGenX through Windows Firewall (LAN access)…"
  nsExec::Exec 'netsh advfirewall firewall delete rule name="SmartGenX"'
  nsExec::Exec 'netsh advfirewall firewall add rule name="SmartGenX" dir=in action=allow program="$INSTDIR\SmartGenX.exe" enable=yes profile=any'
!macroend

!macro customUnInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="SmartGenX"'
!macroend

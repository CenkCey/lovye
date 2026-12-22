!macro customInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Lovye"'
  nsExec::Exec 'netsh advfirewall firewall add rule name="Lovye" dir=in action=allow program="$INSTDIR\${APP_EXECUTABLE_FILENAME}" profile=private,domain enable=yes'
!macroend

!macro customUnInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Lovye"'
!macroend

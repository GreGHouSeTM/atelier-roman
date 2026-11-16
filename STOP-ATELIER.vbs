Option Explicit
' Atelier Roman : arret du serveur local (port 3000).
Dim shell, command, result
Set shell = CreateObject("WScript.Shell")
command = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command " & _
          """$c = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue; " & _
          "if (-not $c) { exit 2 }; " & _
          "$c.OwningProcess | Sort-Object -Unique | ForEach-Object { & taskkill.exe /PID $_ /T /F 2>$null | Out-Null }; exit 0"""
result = shell.Run(command, 0, True)
If result = 2 Then
  MsgBox "Atelier Roman n'etait pas ouvert.", 64, "Atelier Roman"
Else
  MsgBox "Atelier Roman est arrete. Vous pouvez fermer l'onglet du navigateur. Vos romans sont enregistres.", 64, "Atelier Roman"
End If

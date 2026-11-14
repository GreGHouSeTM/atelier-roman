Option Explicit
Dim shell, command
Set shell = CreateObject("WScript.Shell")
command = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command " & _
          """$connections = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue; " & _
          "$connections.OwningProcess | Sort-Object -Unique | ForEach-Object { & taskkill.exe /PID $_ /T /F 2>$null | Out-Null }"""
' Arrete le processus qui ecoute sur le port local de l'application.
shell.Run command, 0, True
MsgBox "La demande d'arret a ete envoyee. Tu peux fermer l'onglet du navigateur.", 64, "Atelier Roman"

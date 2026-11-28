Option Explicit
' Atelier Roman : demarrage par double-clic.
' Lance START-WINDOWS.bat dans une fenetre reduite (visible dans la barre des taches) :
' le navigateur s'ouvre tout seul quand l'application est prete, et en cas de probleme
' le message reste lisible dans cette fenetre.
Dim shell, fso, folder
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = folder
shell.Run "cmd.exe /d /c """ & folder & "\START-WINDOWS.bat""", 7, False

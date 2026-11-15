Option Explicit
Dim shell, fso, folder, command
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = folder
command = "cmd.exe /c """ & folder & "\START-WINDOWS.bat"""
' Lance le serveur sans afficher la fenetre de commande.
shell.Run command, 0, False

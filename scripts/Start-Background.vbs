Option Explicit
Dim shell, files, root, executable
Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
root = files.GetParentFolderName(WScript.ScriptFullName)
executable = files.BuildPath(root, "StickerNhaLam.exe")
If Not files.FileExists(executable) Then WScript.Quit 1
shell.CurrentDirectory = root
shell.Run Chr(34) & executable & Chr(34) & " --background", 0, False

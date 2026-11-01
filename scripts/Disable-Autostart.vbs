Option Explicit
Dim shell, files, shortcut
Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
shortcut = files.BuildPath(shell.SpecialFolders("Startup"), "StickerNhaLam.lnk")
If files.FileExists(shortcut) Then files.DeleteFile shortcut, True
MsgBox "Automatic startup disabled." & vbCrLf & "This does not stop an already running bridge.", 64, "Sticker Nha Lam"

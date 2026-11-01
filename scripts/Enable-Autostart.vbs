Option Explicit
Dim shell, files, root, target, shortcut, startup
Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
root = files.GetParentFolderName(WScript.ScriptFullName)
target = files.BuildPath(root, "Start-Background.vbs")
If Not files.FileExists(target) Or Not files.FileExists(files.BuildPath(root, "StickerNhaLam.exe")) Then
    MsgBox "Extract the whole ZIP before enabling startup.", 48, "Sticker Nha Lam"
    WScript.Quit 1
End If
startup = shell.SpecialFolders("Startup")
Set shortcut = shell.CreateShortcut(files.BuildPath(startup, "StickerNhaLam.lnk"))
shortcut.TargetPath = shell.ExpandEnvironmentStrings("%SystemRoot%\System32\wscript.exe")
shortcut.Arguments = Chr(34) & target & Chr(34)
shortcut.WorkingDirectory = root
shortcut.Description = "Sticker Nha Lam local bridge - start in background at sign-in"
shortcut.WindowStyle = 7
shortcut.Save
MsgBox "Enabled: Sticker Nha Lam will run in the background after Windows sign-in." & vbCrLf & "Keep this extracted folder in the same location." & vbCrLf & "To start now, run Start-Background.vbs.", 64, "Sticker Nha Lam"

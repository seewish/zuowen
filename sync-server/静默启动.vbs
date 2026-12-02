' 海洋学习屋 · 错题本同步服务 —— 静默启动器
' 供 Windows 计划任务调用：隐藏窗口运行，日志写到 sync-server.log
Option Explicit

Dim fso, shell, baseDir, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

baseDir = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = baseDir

cmd = """" & baseDir & "\启动同步服务.bat"" --silent"

' 0 = 隐藏窗口, False = 不等待
shell.Run cmd, 0, False

' 海洋学习屋 · 错题本同步服务 —— 开机自启入口
'
' 放在 Windows 启动文件夹里，登录后自动运行。
' 会检查服务是否已在运行，避免重复启动。
'
Option Explicit

Dim fso, shell, baseDir, syncDir, batPath, logPath, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

' 本文件所在目录（启动文件夹），项目路径写死在这里
syncDir = "D:\anzhuang\WorkBuddyData\2026-12-01-19-41-20\study-home\sync-server"
batPath = syncDir & "\启动同步服务.bat"

If Not fso.FileExists(batPath) Then
  ' 项目移动过就不管了，静默退出
  WScript.Quit 0
End If

' 检查端口是否已被占用（服务已在跑就不重复启动）
On Error Resume Next
Dim http, busy
Set http = CreateObject("MSXML2.XMLHTTP")
http.Open "GET", "http://127.0.0.1:8919/api/status", False
http.setRequestHeader "Connection", "close"
http.Send
If Err.Number = 0 Then
  If http.Status = 200 Then
    ' 已在运行，直接退出
    WScript.Quit 0
  End If
End If
On Error GoTo 0

shell.CurrentDirectory = syncDir
cmd = """" & batPath & """ --silent"
shell.Run cmd, 0, False

' run-hidden.vbs (A2 fix round 2): runs a launcher .cmd with NO console window and returns its exit code, so a task that waits hours for an idle PC
' puts nothing on the user's screen (same pattern as the supervisor's run.vbs). Starts nothing else.
'   wscript.exe //B //nologo run-hidden.vbs "<launcher.cmd>" "<yyyy-MM-dd HH:mm or ->" "<extra argument or ->"
' The second argument becomes the environment variable WAIT_DEADLINE of the launcher ("-" = leave it unset); the third is passed to the launcher (step1: keep).
Set sh = CreateObject("WScript.Shell")
If WScript.Arguments.Count < 3 Then WScript.Quit 2
q = Chr(34)
If WScript.Arguments(1) <> "-" Then sh.Environment("Process")("WAIT_DEADLINE") = WScript.Arguments(1)
cmdline = "cmd.exe /c " & q & q & WScript.Arguments(0) & q
If WScript.Arguments(2) <> "-" Then cmdline = cmdline & " " & WScript.Arguments(2)
cmdline = cmdline & q
WScript.Quit sh.Run(cmdline, 0, True)

# count of headless grader processes on this PC (claude -p with --output-format json); prints a number only
@(Get-CimInstance Win32_Process -Filter "Name='claude.exe'" | Where-Object { $_.CommandLine -match '--output-format\s+json(\s|$)' }).Count

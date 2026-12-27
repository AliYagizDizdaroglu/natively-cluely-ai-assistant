param([string]$OutDir)
Add-Type -AssemblyName System.Speech
$f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(24000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
$t = [ordered]@{
 X01='Walk me through how you would store user sessions for a web shop.'; X02='No, I mean in Postgres, not in Redis.'
 X03='Explain how you would scale an image upload service.'; X04='When I say scale, I mean ten million users.'
 X05='Tell me how you would roll back a bad deployment.'; X06='Okay.'
 X07='Describe how you would find a memory leak in a Node service.'; X08='Take your time.'
 X09='Talk me through how you would design a rate limiter.'; X10='Assume we run in three regions.'; X11='And the budget is small.'
 X12='Walk me through how DNS resolution works.'; X13='Walk me through how DNS resolution works.'
}
foreach ($k in $t.Keys) { $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SelectVoice('Microsoft David Desktop'); $s.SetOutputToWaveFile((Join-Path $OutDir "$k.wav"),$f); $s.Speak($t[$k]); $s.Dispose() }
'made ' + $t.Count

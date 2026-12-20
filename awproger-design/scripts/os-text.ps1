[CmdletBinding()]
param([ValidateRange(100,1000)][int]$MinimumPercent=100)
$ErrorActionPreference='Stop'
# PowerShell 7 has no built-in WinRT projection. Use Windows PowerShell for this read.
$read='$ErrorActionPreference="Stop"; [int][Math]::Round(100 * [Windows.UI.ViewManagement.UISettings,Windows.UI.ViewManagement,ContentType=WindowsRuntime]::new().TextScaleFactor)'
function Read-CurrentTextPercent {
    $value=& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command $read
    if ($LASTEXITCODE -or [int]$value -lt 100) { throw 'Windows TextScaleFactor unavailable' }
    return [int]$value
}
$before=Read-CurrentTextPercent
if ($before -lt $MinimumPercent) {throw "OS text $before%, requires at least $MinimumPercent%. No setting changed."}
$probe=@"
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try {
  const rows=[];
  for(const demo of ['components','animations']) for(const width of [320,1440]) for(const colorScheme of ['light','dark']){
   const page=await browser.newPage({offline:true,colorScheme,reducedMotion:'reduce',viewport:{width,height:width===320?568:900}});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route(/^https?:/i,r=>r.abort());
   await page.goto(pathToFileURL(path.resolve(process.argv[1],demo,'index.html')).href);
   const result=await page.evaluate(async()=>{
    await document.fonts.ready;
    const size=el=>parseFloat(getComputedStyle(el).fontSize);
    const clipped=[...document.querySelectorAll('h1,h2,button,label,a')].filter(el=>el.clientWidth>0 && (el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1)).map(el=>el.id||el.tagName);
    return {rootPx:size(document.documentElement),bodyPx:size(document.body),headingPx:size(document.querySelector('h1')),overflow:document.documentElement.scrollWidth-innerWidth,reviewClipping:clipped};
   });
   rows.push({demo,width,colorScheme,...result,errors});
   await page.close();
  }
  console.log(JSON.stringify({windowsTextPercent:Number(process.argv[2]),chrome:browser.version(),rows}));
  if(rows.some(r=>r.overflow>0||r.errors.length))process.exitCode=1;
 } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
"@
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    $report=& node -e $probe $PWD.Path $before
    $code=$LASTEXITCODE
    if((Read-CurrentTextPercent) -ne $before){throw 'Text scale changed during measurement. Repeat the check.'}
    $report
    if($code){throw 'Browser probe failed. Check output and dependencies.'}
} finally {Pop-Location}

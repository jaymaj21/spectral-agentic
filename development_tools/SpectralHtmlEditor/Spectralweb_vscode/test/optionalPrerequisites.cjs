'use strict';
// Local test launcher diagnostics, not an installer. Never invoke a shell,
// download an executable, silently try a different explicit path, or mark a
// failing product assertion as a missing prerequisite.
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const BLOCKED_EXIT=77,MARKER='SPECTRAL_TEST_BLOCKED:',HOST_COMPLETE='SPECTRAL_NATIVE_HOST_COMPLETE';
const REASONS=Object.freeze({
    BROWSER_EXECUTABLE:'Chrome, Chromium or Edge executable unavailable. Set CHROME_PATH to its literal executable path.',
    BROWSER_WRAPPER:'Chromium launcher cannot find its underlying executable. Set CHROME_PATH to a working browser.',
    BROWSER_JAVA:'Java executable unavailable on PATH; the fixture requires Java and the bundled PlantUML jar.',
    HOST_EXECUTABLE:'VS Code desktop executable unavailable. Set VSCODE_PATH to its literal executable path.',
    HOST_DISPLAY:'No graphical display (DISPLAY or WAYLAND_DISPLAY) for the native VS Code extension host.'
});
const ALLOWED=Object.freeze({browser:Object.freeze(['BROWSER_EXECUTABLE','BROWSER_WRAPPER','BROWSER_JAVA']),host:Object.freeze(['HOST_EXECUTABLE','HOST_DISPLAY'])});
class BlockedPrerequisite extends Error {
    constructor(reason){if(!Object.hasOwn(REASONS,reason))throw Error('Unknown prerequisite reason.');super(REASONS[reason]);this.reason=reason;}
}
function candidates(kind,{platform=process.platform,env=process.env}={}){
    const p=platform==='win32'?path.win32:path.posix;
    const roots=(...v)=>[...new Set(v.filter(x=>typeof x==='string'&&p.isAbsolute(x)&&x.length>0))];
    let list=[];
    if(platform==='win32'){
        const privateRoot=roots(env.LOCALAPPDATA);
        const systems=roots(env.ProgramFiles,env.PROGRAMFILES,env['ProgramFiles(x86)'],env['PROGRAMFILES(X86)'],'C:/Program Files','C:/Program Files (x86)');
        if(kind==='host'){
            list.push(...privateRoot.map(x=>p.join(x,'Programs','Microsoft VS Code','Code.exe')),
                ...systems.map(x=>p.join(x,'Microsoft VS Code','Code.exe')));
        }else{
            for(const x of [...privateRoot,...systems]) list.push(p.join(x,'Google','Chrome','Application','chrome.exe'),p.join(x,'Microsoft','Edge','Application','msedge.exe'),p.join(x,'Chromium','Application','chrome.exe'));
        }
    }else if(platform==='darwin'){
        const applications=roots('/Applications',env.HOME?p.join(env.HOME,'Applications'):null);
        for(const x of applications)list.push(...(kind==='host'?[p.join(x,'Visual Studio Code.app','Contents','MacOS','Electron')]:
            [p.join(x,'Google Chrome.app','Contents','MacOS','Google Chrome'),p.join(x,'Chromium.app','Contents','MacOS','Chromium'),p.join(x,'Microsoft Edge.app','Contents','MacOS','Microsoft Edge')]));
    }else if(kind==='host'){
        list.push('/usr/share/code/code','/opt/visual-studio-code/code','/usr/bin/code','/usr/local/bin/code','/snap/bin/code');
    }else{
        list.push('/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome','/usr/bin/microsoft-edge','/usr/local/bin/chromium','/snap/bin/chromium');
    }
    const names=platform==='win32'?(kind==='host'?['Code.exe']:['chrome.exe','msedge.exe']):(kind==='host'?['code']:['chromium','chromium-browser','google-chrome','microsoft-edge']);
    // Only absolute PATH entries, never the current directory or a relative
    // implicit executable. Explicit environment overrides remain literal.
    for(const dir of roots(...String(env.PATH??env.Path??'').split(platform==='win32'?';':':')))for(const name of names)list.push(p.join(dir,name));
    return [...new Set(list)];
}
function executable(file,platform=process.platform,io=fs){
    try{
        if(platform==='win32'&&!/\.exe$/i.test(file))return false;
        if(!io.statSync(file).isFile())return false;
        io.accessSync(file,platform==='win32'?fs.constants.R_OK:fs.constants.X_OK);return true;
    }catch{return false;}
}
function selectExecutable(kind,{platform=process.platform,env=process.env,cwd=process.cwd(),io=fs}={}){
    if(!['host','browser'].includes(kind))throw Error('Unknown optional test launcher.');
    const variable=kind==='host'?'VSCODE_PATH':'CHROME_PATH',reason=kind==='host'?'HOST_EXECUTABLE':'BROWSER_EXECUTABLE';
    const p=platform==='win32'?path.win32:path.posix;
    if(env[variable]!==undefined&&env[variable]!==''){
        const override=env[variable];
        if(typeof override!=='string'||override.includes('\0'))throw new BlockedPrerequisite(reason);
        const file=p.resolve(cwd,override);
        if(!executable(file,platform,io))throw new BlockedPrerequisite(reason);
        return file;
    }
    const found=candidates(kind,{platform,env}).find(file=>executable(file,platform,io));
    if(!found)throw new BlockedPrerequisite(reason);
    return found;
}
function probe(command,args,{spawn=spawnSync,env=process.env}={}){
    return spawn(command,args,{env,windowsHide:true,encoding:'utf8',timeout:10000,maxBuffer:64*1024,shell:false});
}
function preflightHost(options={}){
    const platform=options.platform??process.platform,env=options.env??process.env;
    const binary=selectExecutable('host',options);
    if(platform==='linux'&&!env.DISPLAY&&!env.WAYLAND_DISPLAY)throw new BlockedPrerequisite('HOST_DISPLAY');
    return binary;
}
function preflightBrowser(options={}){
    const platform=options.platform??process.platform;
    const browser=selectExecutable('browser',options);
    // A POSIX shim may be present but its compiled browser missing (our
    // actual cloud Chromium case). Probe only on Linux; Windows programs
    // are not assumed to implement a non-GUI --version command.
    if(platform==='linux'){
        const p=probe(browser,['--version'],options);
        if(p.error?.code==='ENOENT')throw new BlockedPrerequisite('BROWSER_EXECUTABLE');
        if(p.status===127&&/^.*:\s*exec:\s*.+:\s*(?:not found|No such file or directory)\s*$/mi.test(String(p.stderr??'')))
            throw new BlockedPrerequisite('BROWSER_WRAPPER');
        if(p.error||p.status!==0)throw Error('Browser version probe failed: '+(p.error?.code??p.signal??p.status)+'. Check CHROME_PATH; not classified as an unavailable dependency.');
    }
    if(options.requireJava===false)return browser;
    const java=probe('java',['-version'],options);
    if(java.error?.code==='ENOENT')throw new BlockedPrerequisite('BROWSER_JAVA');
    if(java.error||java.status!==0)throw Error('Java version probe failed: '+(java.error?.code??java.signal??java.status)+'. Check Java on PATH.');
    return browser;
}
function reportLauncherError(error,kind,log=console.error){
    if(error instanceof BlockedPrerequisite&&ALLOWED[kind]?.includes(error.reason)){
        log(MARKER+error.reason);log(error.message);return BLOCKED_EXIT;
    }
    log(error?.stderr||error?.message||String(error),error?.stdout||'');return 1;
}
function classifySuiteResult(result,optionalKind){
    if(result.error?.code==='ENOENT')return {status:'blocked',reason:'command or working directory unavailable'};
    if(!result.error&&!result.signal&&result.status===BLOCKED_EXIT&&Object.hasOwn(ALLOWED,optionalKind)){
        const markers=String(result.stderr??'').split(/\r?\n/).filter(s=>s.startsWith(MARKER));
        const reason=markers.length===1?markers[0].slice(MARKER.length):null;
        if(ALLOWED[optionalKind].includes(reason))return {status:'blocked',reason:REASONS[reason]};
    }
    if(result.error||result.signal||result.status!==0)return {status:'failed',reason:String(result.error?.message||result.signal||result.status)};
    return {status:'passed'};
}
function hostCompleted(stdout){return String(stdout??'').split(/\r?\n/).some(x=>x===HOST_COMPLETE);}
module.exports={BLOCKED_EXIT,MARKER,HOST_COMPLETE,hostCompleted,REASONS,BlockedPrerequisite,candidates,selectExecutable,preflightHost,preflightBrowser,reportLauncherError,classifySuiteResult};

'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const P=require('./optionalPrerequisites.cjs');
const mockFiles=files=>({statSync(p){if(!files.includes(p))throw Object.assign(Error('missing'),{code:'ENOENT'});return {isFile:()=>true};},accessSync(){}});
const failReason=(fn,reason)=>assert.throws(fn,e=>e instanceof P.BlockedPrerequisite&&e.reason===reason);
module.exports=test=>{
    test('portable executable discovery uses platform-specific installed paths, literal explicit override and no fallback for invalid override',()=>{
        const host='C:\\Users\\Fixture\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe',chrome='C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
        const win={platform:'win32',cwd:'C:\\fixture',env:{LOCALAPPDATA:'C:\\Users\\Fixture\\AppData\\Local',ProgramFiles:'C:\\Program Files',PATH:'.;relative;C:\\Tools'},io:mockFiles([host,chrome])};
        assert.equal(P.selectExecutable('host',win),host);assert.equal(P.selectExecutable('browser',win),chrome);
        assert.ok(P.candidates('host',win).includes('C:\\Tools\\Code.exe'));assert.ok(!P.candidates('host',win).includes('relative\\Code.exe'));
        const explicit='C:\\some folder\\literal & brackets [].exe';
        assert.equal(P.selectExecutable('host',{...win,env:{...win.env,VSCODE_PATH:explicit},io:mockFiles([host,explicit])}),explicit);
        failReason(()=>P.selectExecutable('host',{...win,env:{...win.env,VSCODE_PATH:'C:\\missing.exe'}}),'HOST_EXECUTABLE');
        failReason(()=>P.selectExecutable('host',{...win,env:{...win.env,VSCODE_PATH:'C:\\fake.cmd'},io:mockFiles(['C:\\fake.cmd'])}),'HOST_EXECUTABLE');
        const mac='/Applications/Visual Studio Code.app/Contents/MacOS/Electron';
        assert.equal(P.selectExecutable('host',{platform:'darwin',env:{PATH:''},cwd:'/tmp',io:mockFiles([mac])}),mac);
        const linux='/opt/visual-studio-code/code';
        assert.equal(P.selectExecutable('host',{platform:'linux',env:{PATH:''},cwd:'/tmp',io:mockFiles([linux])}),linux);
        failReason(()=>P.preflightHost({platform:'linux',env:{PATH:''},cwd:'/tmp',io:mockFiles([linux])}),'HOST_DISPLAY');
        assert.equal(P.preflightHost({platform:'linux',env:{PATH:'',WAYLAND_DISPLAY:'wayland-fixture'},cwd:'/tmp',io:mockFiles([linux])}),linux);
    });
    test('browser preflight distinguishes actual shim missing executable, missing Java and genuine probe failure using literal argv',()=>{
        const browser='/usr/bin/chromium',base={platform:'linux',env:{PATH:'/usr/bin'},cwd:'/tmp',io:mockFiles([browser])};
        const calls=[],ok={status:0,stdout:'Chromium test',stderr:''};
        const probe=outcomes=>(...args)=>{calls.push(args);return outcomes.shift();};
        assert.equal(P.preflightBrowser({...base,spawn:probe([ok,ok])}),browser);
        assert.equal(P.preflightBrowser({...base,requireJava:false,spawn:probe([ok])}),browser);
        assert.equal(calls[0][0],browser);assert.deepEqual(calls[0][1],['--version']);
        assert.equal(calls[0][2].shell,false);assert.equal(calls[1][0],'java');assert.deepEqual(calls[1][1],['-version']);
        failReason(()=>P.preflightBrowser({...base,spawn:probe([{status:127,stderr:'/usr/bin/chromium: 153: exec: /usr/lib/chromium/chromium: not found\n'}])}),'BROWSER_WRAPPER');
        failReason(()=>P.preflightBrowser({...base,spawn:probe([ok,{error:{code:'ENOENT'}}])}),'BROWSER_JAVA');
        assert.throws(()=>P.preflightBrowser({...base,spawn:probe([{status:127,stderr:'fixture assertion failed'}])}),/probe failed/);
        assert.throws(()=>P.preflightBrowser({...base,spawn:probe([{error:{code:'ETIMEDOUT'}}])}),/probe failed/);
        assert.throws(()=>P.preflightBrowser({...base,spawn:probe([ok,{status:1,stderr:'fixture Java failure'}])}),/Java version probe failed/);
        const file='C:\\custom folder\\chrome.exe';calls.length=0;
        assert.equal(P.preflightBrowser({platform:'win32',env:{CHROME_PATH:file},cwd:'C:\\fixture',io:mockFiles([file]),spawn:probe([ok])}),file);
        assert.equal(calls.length,1);assert.equal(calls[0][0],'java'); // avoid an unintended browser GUI version launch
    });
    test('optional result classifier only recognizes validated scoped blocked markers and never masks assertion failure or early host success',()=>{
        const result=(status,stderr='',extra={})=>({status,stderr,stdout:'',signal:null,...extra});
        const h=P.MARKER+'HOST_DISPLAY',b=P.MARKER+'BROWSER_WRAPPER';
        assert.equal(P.classifySuiteResult(result(77,h),'host').status,'blocked');
        assert.equal(P.classifySuiteResult(result(77,b),'browser').status,'blocked');
        for(const x of [result(77,h),result(77,'non-specific'),result(77,h+'\n'+h),result(77,P.MARKER+'UNKNOWN'),result(1,b),result(127,b),result(77,b,{error:{code:'ETIMEDOUT'}}),result(77,b,{signal:'SIGTERM'}),result(77,'',{stdout:b})])
            assert.equal(P.classifySuiteResult(x,'browser').status,'failed');
        assert.equal(P.classifySuiteResult(result(77,h),null).status,'failed');
        assert.equal(P.classifySuiteResult(result(0,h),'host').status,'passed');
        assert.equal(P.classifySuiteResult(result(null,'',{error:{code:'ENOENT'}}),'browser').status,'blocked');
        assert.equal(P.classifySuiteResult(result(1,'actual assertion failed'),'host').status,'failed');
        assert.equal(P.hostCompleted('PASS: registered custom editor\n'),false);
        assert.equal(P.hostCompleted('a\n'+P.HOST_COMPLETE+'\r\nb'),true);
        assert.equal(P.hostCompleted('prefix '+P.HOST_COMPLETE),false);
        const log=[];assert.equal(P.reportLauncherError(new P.BlockedPrerequisite('HOST_DISPLAY'),'host',(...a)=>log.push(a)),77);
        assert.equal(log[0][0],h);assert.equal(P.reportLauncherError(Error('actual assertion failed'),'host',()=>{}),1);
    });
    test('actual optional-only root CLI rejects invalid flags and classifies missing explicit executables without running core',()=>{
        const root=path.resolve(__dirname,'../../../../'),entry=path.join(root,'check-spectral.cjs'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-optional-missing-'));
        try{
            const absent=path.join(tmp,'missing.exe'),run=(args,env={})=>spawnSync(process.execPath,[entry,...args],{encoding:'utf8',env:{...process.env,...env},timeout:20000});
            for(const [flag,variable,reason] of [['--browser','CHROME_PATH','BROWSER_EXECUTABLE'],['--host','VSCODE_PATH','HOST_EXECUTABLE']]){
                const r=run([flag,'--optional-only'],{[variable]:absent});assert.equal(r.status,2,r.stderr);
                assert.match(r.stdout,/SKIPPED core \(explicit --optional-only\)/);assert.match(r.stdout,new RegExp('Suites passed 0 failed 0 blocked '+(flag==='--browser'?2:1)));
                assert.equal(r.stderr.split(P.MARKER+reason).length-1,flag==='--browser'?2:1);assert.ok(!r.stdout.includes('Web core and command tests'));
            }
            assert.equal(run(['--optional-only']).status,1);assert.equal(run(['--invalid']).status,1);
            assert.deepEqual(fs.readdirSync(tmp),[]);
        }finally{fs.rmSync(tmp,{recursive:true,force:true});}
    });
    test('actual local fake host executable respects literal path/arguments, final completion and real failure classification',()=>{
        if(process.platform==='win32')return; // model tests above run on every OS; this POSIX fixture uses a shebang.
        const root=path.resolve(__dirname,'../../../../'),entry=path.join(root,'check-spectral.cjs'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-optional-fake-'));
        const fixture=path.join(tmp,'fake VS Code ; [literal]'),capture=path.join(tmp,'argv.json');
        try{
            const write=(body)=>{fs.writeFileSync(fixture,'#!/usr/bin/env node\n'+body+'\n',{mode:0o700});fs.chmodSync(fixture,0o700);};
            const run=()=>spawnSync(process.execPath,[entry,'--host','--optional-only'],{encoding:'utf8',env:{...process.env,VSCODE_PATH:fixture,DISPLAY:':fixture',PATH:path.dirname(process.execPath)+path.delimiter+(process.env.PATH??''),SPECTRAL_TEST_ARGV_CAPTURE:capture},timeout:20000});
            write("require('node:fs').writeFileSync(process.env.SPECTRAL_TEST_ARGV_CAPTURE,JSON.stringify(process.argv.slice(2))); console.log('PASS: fixture-only final marker'); console.log("+JSON.stringify(P.HOST_COMPLETE)+");");
            let r=run();assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/Suites passed 1 failed 0 blocked 0/);
            const argv=JSON.parse(fs.readFileSync(capture,'utf8'));assert.equal(argv.filter(x=>x.startsWith('--user-data-dir=')).length,1);
            assert.equal(argv.filter(x=>x.startsWith('--extensions-dir=')).length,1);
            assert.equal(argv.filter(x=>x.startsWith('--extensionDevelopmentPath=')).length,1);
            assert.equal(argv.filter(x=>x.startsWith('--extensionTestsPath=')).length,1);
            write("console.log('PASS: registered custom editor');");r=run();assert.equal(r.status,1,r.stderr);assert.match(r.stdout,/Suites passed 0 failed 1 blocked 0/);assert.match(r.stderr,/Missing final native host/);
            write("console.error("+JSON.stringify(P.MARKER+'HOST_DISPLAY')+");process.exit(77);");r=run();assert.equal(r.status,1);assert.match(r.stdout,/Suites passed 0 failed 1 blocked 0/);
            write("console.error('fixture actual assertion failed');process.exit(1);");r=run();assert.equal(r.status,1);assert.match(r.stdout,/Suites passed 0 failed 1 blocked 0/);
        }finally{fs.rmSync(tmp,{recursive:true,force:true});}
    });
};

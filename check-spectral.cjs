// Run from an unpacked, private Spectral snapshot with Node 18+.
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const jm = path.join(__dirname,'development_tools','JMWrap');
const web = path.join(__dirname,'development_tools','SpectralHtmlEditor','Spectralweb_vscode');
const argv=process.argv.slice(2),flags=[],selectedLabels=[];
const usage='Usage: node check-spectral.cjs [--browser] [--tk] [--host] [--web-shards] [--optional-only with at least one optional group] [--list | --plan-json | --receipt-json] [--suite "exact label" ...]';
const failUsage=message=>{console.error(message+'\n'+usage);process.exit(1);};
for(let i=0;i<argv.length;i++){
    const a=argv[i];
    if(a==='--suite'){
        const label=argv[++i];if(!label||label.startsWith('--')||selectedLabels.includes(label))failUsage('Missing or duplicate exact suite label.');
        selectedLabels.push(label);
    }else if(['--browser','--tk','--host','--optional-only','--web-shards','--list','--plan-json','--receipt-json'].includes(a)&&!flags.includes(a))flags.push(a);
    else if(a==='--help'&&argv.length===1){console.log(usage);process.exit(0);}
    else failUsage('Unknown or duplicate option.');
}
const spectralFlags=flags.filter(f=>['--browser','--tk','--host','--optional-only','--web-shards'].includes(f));
const {classifySuiteResult}=require(path.join(web,'test','optionalPrerequisites.cjs'));
const optionalOnly=flags.includes('--optional-only'),planOnly=flags.includes('--list')||flags.includes('--plan-json');
if([flags.includes('--list'),flags.includes('--plan-json'),flags.includes('--receipt-json')].filter(Boolean).length>1||
    (optionalOnly&&(!flags.some(f=>['--browser','--tk','--host'].includes(f))||flags.includes('--web-shards'))))
    failUsage('Conflicting report or optional-only flags.');
const tcl = process.env.TCLSH || 'tclsh';
let passed = 0, blocked = 0, failed = 0;
const plan=[],outcomes=[],skipMessages=[];
let category='core';
function run(label,cwd,command,args,env={},timeout=120000,optionalKind=null){
    plan.push({label,category,cwd,command,args,env,timeout,optionalKind,kind:'subprocess'});
}
function executeSuite(label, cwd, command, args, env={}, timeout=120000, optionalKind=null) {
    console.log('\n##', label);
    const p = spawnSync(command, args, {cwd, windowsHide:true, encoding:'utf8',
        env:{...process.env,...env}, timeout, maxBuffer:4*1024*1024});
    if (p.stdout) console.log(p.stdout.trimEnd());
    if (p.stderr) console.error(p.stderr.trimEnd());
    const outcome=classifySuiteResult(p,optionalKind);
    if(outcome.status==='blocked'){console.error('BLOCKED',p.error?.code==='ENOENT'?command+' or working directory unavailable':outcome.reason);blocked++;}
    else if(outcome.status==='failed'){console.error('FAILED',outcome.reason);failed++;}
    else passed++;
    return outcome.status;
}
function runWebShards(){
    console.log('\n## Web core and command tests (sequential exact registration partitions)');
    const v=require(path.join(web,'test','webVerificationPlan.cjs')),receipts=[];
    const runPart=(args,timeout)=>spawnSync(process.execPath,['test/run-tests.js',...args],{cwd:web,windowsHide:true,
        encoding:'utf8',timeout,maxBuffer:4*1024*1024});
    let plan;
    try{
        const p=runPart(['--plan-json'],30000);
        if(p.error||p.status!==0)throw Error('Cannot obtain the web registration plan: '+(p.error?.message??p.status));
        plan=v.validatePlan(JSON.parse(p.stdout));
    }catch(e){console.error('FAILED',e.message);failed++;return 'failed';}
    console.log('Exact registration plan '+plan.planSha256+' · '+plan.total+' cases · '+plan.shards.length+' shards');
    let errors=0;
    for(const shard of plan.shards){
        console.log('\n### '+shard.id+' ('+shard.cases.length+' cases)');
        const p=runPart(['--shard',shard.id,'--plan-sha256',plan.planSha256],240000);
        if(p.stdout)console.log(p.stdout.trimEnd());if(p.stderr)console.error(p.stderr.trimEnd());
        try{
            if(p.error||p.status!==0||p.signal)throw Error('Web shard process failed: '+(p.error?.message??p.signal??p.status));
            receipts.push(v.validateReceipt(plan,shard.id,v.parseReceipt(p.stdout)));
        }catch(e){errors++;console.error('FAILED '+shard.id+': '+e.message);}
    }
    try{
        if(errors)throw Error(errors+' failed web shard(s).');
        const count=v.validateComplete(plan,receipts);
        console.log(count+' tests passed across '+plan.shards.length+' exact registered shards');passed++;return 'passed';
    }catch(e){console.error('FAILED aggregate web group: '+e.message);failed++;return 'failed';}
}
if(!optionalOnly){
    // The growing 600+ case web suite reached the old six-minute
    // limit on the cloud executor while still passing assertions. Allow
    // ten minutes for this group only; preserve every test and fail on
    // genuine assertion/exit errors. Other groups keep two minutes unless explicitly noted.
    if(flags.includes('--web-shards'))plan.push({label:'Web core and command tests (sequential exact registration partitions)',category,kind:'web-shards'});
    else run('Web core and command tests',web,process.execPath,['test/run-tests.js'],{},600000);
    for (const test of ['test_search_modes','test_text_undo','test_plain_text_paste',
                       'test_windows_clipboard','test_tk_clipboard_cut','test_tk_clipboard_embedded','test_tk_quick_clipboard','test_tk_direct_delete','test_read_aloud','plugin_swift_test']) {
        run(test,jm,tcl,[test+'.tcl']);
    }
    run('Loopback TCP clients and server',jm,process.execPath,['test_cmd_server.cjs'],{TCLSH:tcl});
    run('Strict SIP/1 Tcl protocol conformance',jm,process.execPath,['test_sip_protocol.cjs'],{TCLSH:tcl});
    run('Tcl scoped exact-byte digest proof (fixed local helper)',jm,tcl,['test_sip_digest_scope.tcl']);
    run('Tk local typed PNG preflight (fixed helper, no grant)',jm,tcl,['test_sip_tk_png_preflight.tcl']);
    run('Exact decoded PNG RGBA sample identity (independent fixtures)',web,process.execPath,['test/test-semantic-png-pixels.cjs']);
    run('Fixed local PNG pixel proof (strict typed Node CLI)',jm,process.execPath,['test-sip-preflight-png-pixels.cjs']);
    run('Tk fixed typed PNG pixel bridge and explicit v2 codec',jm,tcl,['test_tk_png_pixels_v2.tcl'],{},180000);
    run('Tk local typed PNG exclusive sidecar staging (no grant)',jm,tcl,['test_tk_png_stage.tcl'],{},180000);
    run('Tk explicit local v2 typed PNG stage',jm,tcl,['test_tk_png_stage_v2.tcl'],{},180000);
    run('Tk image semantic metadata codec (pure, no grant)',jm,tcl,['test_tk_image_alt_tag.tcl']);
    run('Tk image metadata HLT roundtrip (scalar headless model)',jm,tcl,['test_tk_image_alt_hlt.tcl'],{SPECTRAL_TEST_HLT_COORDINATES:'scalar'});
    run('Tk image metadata HLT roundtrip (UTF-16 headless model)',jm,tcl,['test_tk_image_alt_hlt.tcl'],{SPECTRAL_TEST_HLT_COORDINATES:'utf16'});
    run('Tk v2 guarded image HLT persistence (scalar headless model)',jm,tcl,['test_tk_png_v2_persistence.tcl'],{SPECTRAL_TEST_HLT_COORDINATES:'scalar'},180000);
    run('Tk v2 guarded image HLT persistence (UTF-16 headless model)',jm,tcl,['test_tk_png_v2_persistence.tcl'],{SPECTRAL_TEST_HLT_COORDINATES:'utf16'},180000);
    run('Structured SIP/1 Tcl client interoperability',jm,process.execPath,['test_sip_tcl_client.cjs'],{TCLSH:tcl});
    run('Structured Tcl source proposal client interoperability',jm,process.execPath,['test_sip_tcl_source_proposal.cjs'],{TCLSH:tcl});
    run('Authenticated Tcl SIP/1 session',jm,tcl,['test_sip_session.tcl']);
    run('Separately granted Tcl SIP current-name Save contract',jm,tcl,['test_sip_save_grant.tcl']);
    run('Bounded Tcl SIP/1 loopback interoperability',jm,process.execPath,['test_sip_tcl_loopback.cjs'],{TCLSH:tcl});
    run('Tcl legacy/SIP transport mutual exclusion',jm,tcl,['test_command_mode_exclusion.tcl']);
    run('Tcl unsafe prototype explicit local consent/expiry',jm,tcl,['test_legacy_consent.tcl']);
    run('Tk SIP source-anchor proof (headless model)',jm,tcl,['test_sip_tk_anchors.tcl']);
    run('Tk SIP note sidecar staging',jm,tcl,['test_sip_tk_sidecars.tcl']);
    run('Fixed local Node passive reference carrier preflight (no grant)',jm,process.execPath,['test_sip_preflight_reference.cjs']);
    run('Tk fixed passive reference canonical proof (no grant)',jm,tcl,['test_sip_tk_reference_preflight.tcl']);
    run('Tk passive reference N sidecar staging (no grant)',jm,tcl,['test_sip_tk_reference_stage.tcl']);
    run('Tk passive reference protected transaction (headless model, no activation)',jm,tcl,['test_sip_tk_reference_transaction.tcl'],{},180000);
    run('Tk passive reference existing HLT N/EN roundtrip (headless model)',jm,tcl,['test_sip_tk_reference_hlt.tcl']);
    run('Tk local passive reference N/EN click inspection (headless model)',jm,tcl,['test_tk_passive_reference_inspector.tcl']);
    run('Tk local passive reference controller and persistence (headless model)',jm,tcl,['test_tk_reference_local_controller.tcl'],{},180000);
    run('Tk actual local passive reference menu/controller (headless model)',jm,tcl,['test_tk_reference_local_ui.tcl'],{},180000);
    run('Tk SIP recoverable note transaction (headless model)',jm,tcl,['test_sip_tk_transaction.tcl']);
    run('Tk SIP protected-rich state (headless model)',jm,tcl,['test_sip_tk_protected_state.tcl']);
    run('Tk semantic image ownership (scalar headless model)',jm,tcl,['test_tk_image_ownership.tcl'],{SPECTRAL_TEST_HLT_COORDINATES:'scalar'},180000);
    run('Tk semantic image ownership (UTF-16 headless model)',jm,tcl,['test_tk_image_ownership.tcl'],{SPECTRAL_TEST_HLT_COORDINATES:'utf16'},180000);
    run('Tk explicit v2 semantic image ownership (scalar headless model)',jm,tcl,['test_tk_image_ownership_v2.tcl'],{SPECTRAL_TEST_HLT_COORDINATES:'scalar'},180000);
    run('Tk explicit v2 semantic image ownership (UTF-16 headless model)',jm,tcl,['test_tk_image_ownership_v2.tcl'],{SPECTRAL_TEST_HLT_COORDINATES:'utf16'},180000);
    run('Tk protected image placement plan (headless model)',jm,tcl,['test_tk_image_placement_plan.tcl']);
    run('Tk native overview sample-grid and cache proof (headless model)',jm,tcl,['test_tk_image_overview.tcl'],{},180000);
    run('Tk local native image hooks (scalar headless model)',jm,tcl,['test_tk_native_image_hooks.tcl'],{SPECTRAL_TEST_HLT_COORDINATES:'scalar'},240000);
    run('Tk local native image hooks (UTF-16 headless model)',jm,tcl,['test_tk_native_image_hooks.tcl'],{SPECTRAL_TEST_HLT_COORDINATES:'utf16'},240000);
    run('Tk local v2 image transaction (scalar headless model)',jm,tcl,['test_tk_v2_image_transaction.tcl'],{SPECTRAL_TEST_HLT_COORDINATES:'scalar'},360000);
    run('Tk local v2 image one-shot undo (scalar headless model)',jm,tcl,['test_tk_v2_image_undo.tcl'],{SPECTRAL_TEST_HLT_COORDINATES:'scalar'},360000);
    run('Tk local v2 image one-shot undo (UTF-16 headless model)',jm,tcl,['test_tk_v2_image_undo.tcl'],{SPECTRAL_TEST_HLT_COORDINATES:'utf16'},360000);
    run('Tk local v2 image controller and fixed application dirty hook',jm,tcl,['test_tk_v2_image_local_controller.tcl'],{SPECTRAL_TEST_HLT_COORDINATES:'scalar'},360000);
    // Actual TCP and Tcl candidate transactions can exceed 120s on a throttled
    // cloud executor; isolated exact reruns passed in under 180s. Keep a
    // finite, explicit group-specific ceiling rather than mask timeouts.
    run('Tk SIP authenticated candidate adapter (headless model + real loopback)',jm,tcl,['test_sip_tk_adapter.tcl'],{},360000);
    run('Tk ordinary source save byte fidelity (headless model)',jm,tcl,['test_tk_source_save.tcl']);
    run('Tk exact opened source and companion guard (headless model)',jm,tcl,['test_tk_source_guard.tcl']);
    run('Tk actual application open/save/change refusal integration (headless model)',jm,tcl,['test_tk_source_guard_app.tcl']);
    run('Tk actual HLT note and attachment persistence (headless model)',jm,tcl,['test_tk_hlt_note_persistence.tcl']);
    run('Tk SIP actual HLT Save plan and local persistence bridge (headless model)',jm,tcl,['test_sip_tk_persistence_bridge.tcl'],{},180000);
    run('Experimental Tk SIP local controller and granted Save (headless model + real loopback)',jm,tcl,['test_sip_tk_local_control.tcl'],{},240000);
    run('Actual Node/Tcl CLI current-name Tk Save interoperability',jm,tcl,['test_sip_tk_cli_save.tcl'],{},150000);
    run('Tk isolated passive-reference-only Session actual Node/Tcl CLI (headless editor)',jm,tcl,['test_sip_tk_reference_link_session.tcl'],{},180000);
    run('Tk explicit passive-reference-only local menu grant actual Node/Tcl CLI (headless editor)',jm,tcl,['test_sip_tk_reference_local_grant.tcl'],{},180000);
    run('Tk SIP guarded passive mixed-media HLT Save and restore (headless model)',jm,tcl,['test_sip_tk_passive_save.tcl'],{},180000);
    run('Tk HLT visible-style Save and exact strict restore (BMP headless model)',jm,tcl,['test_sip_tk_style_save.tcl'],{},180000);
    run('Tk HLT visible-style Save and Unicode scalar-coordinate restore',jm,tcl,['test_sip_tk_style_save.tcl'],{SPECTRAL_TEST_HLT_COORDINATES:'scalar'},180000);
    run('Tk HLT visible-style Save and UTF-16-coordinate restore',jm,tcl,['test_sip_tk_style_save.tcl'],{SPECTRAL_TEST_HLT_COORDINATES:'utf16'},180000);
    run('Tk literal attachment UI callbacks (headless model)',jm,tcl,['test_tk_literal_callbacks.tcl']);
    run('Tk exact rich search formatting span (headless Text model)',jm,tcl,['test_tk_search_format_span.tcl']);
    run('Tk bounded double-click whole-word highlighting (headless Text model)',jm,tcl,['test_tk_doubleclick_bulk.tcl']);
    run('Tk current document search arrow navigation (headless Text model)',jm,tcl,['test_tk_search_navigation.tcl']);
    run('Tk original document search result action guard (headless Text model)',jm,tcl,['test_tk_search_result_binding.tcl']);
    run('Tk actual local note revision guard (headless model)',jm,tcl,['test_tk_local_note_guard.tcl']);
    run('Tk local annotation navigator (headless model)',jm,tcl,['test_tk_annotation_inventory.tcl']);
    run('Offline native HLT annotation CLI',jm,tcl,['test_hlt_offline_annotate.tcl'],{},180000);
    run('Offline native HLT batch annotation CLI',jm,tcl,['test_hlt_offline_batch.tcl'],{},180000);
    run('Offline native semantic PNG labels',jm,tcl,['test_hlt_offline_labels.tcl'],{},180000);
    run('Four AI authoring skills release gate',path.join(__dirname,'development_tools','spectral-protocol'),process.execPath,['test-authoring-skills.cjs']);
    run('Tk literal STXT archive and restore (headless model)',jm,tcl,['test_tk_stxt_literal.tcl']);
    run('Tk literal HTML source and styles (actual exporter)',jm,tcl,['test_tk_html_literal_export.tcl']);
    run('Tk literal HTML rich navigation (actual exporter)',jm,tcl,['test_tk_html_navigation.tcl']);
    run('Tk source-neutral HTML media and inert preview (actual exporter)',jm,tcl,['test_tk_html_media.tcl']);
    run('Tk HTML-export labels in faithful web review (actual exporter and typed frame)',jm,process.execPath,['test_tk_html_fidelity_labels.cjs'],{},180000);
    run('Tk semantic image alt literal HTML export (actual exporter)',jm,tcl,['test_tk_html_image_alt.tcl']);
    run('Tk v2 decoded image identity in literal HTML export',jm,tcl,['test_tk_html_image_alt_v2.tcl'],{},180000);
    run('HLT diff lossless material segments and projection (headless model)',jm,tcl,['test_hltdiff_semantic_view.tcl']);
    run('HLT semantic image alt review and guarded commit (headless model)',jm,tcl,['test_hltdiff_image_review.tcl']);
    run('HLT v2 decoded image identity review and guarded merge',jm,tcl,['test_hltdiff_image_v2_review.tcl'],{},180000);
    run('HLT diff literal process arguments and normal-output guard',jm,tcl,['test_hltdiff_argv.tcl']);
    run('HLT literal revision retrieval (local Git and backend fixtures)',jm,tcl,['test_hltdiff_vcs_argv.tcl']);
    run('HLT plain source and merge revision guards (headless Text model)',jm,tcl,['test_hltdiff_plain_guard.tcl']);
    run('HLT global document metadata review (headless Text model)',jm,tcl,['test_hltdiff_document_metadata.tcl']);
    run('HLT fixed-point layout and scroll callback stability (headless Tk model)',jm,tcl,['test_hltdiff_scroll_stability.tcl']);
    run('HLT bounded inline character comparison and large padding',jm,tcl,['test_hltdiff_inline_budget.tcl']);
    run('HLT rendered-side canonical material guard (headless Tk dump model)',jm,tcl,['test_hltdiff_side_canonical.tcl']);
    run('HLT embedded merge preview lifecycle (headless Tk geometry model)',jm,tcl,['test_hltdiff_merge_dock.tcl']);
    run('HLT current diff orange outline (headless Tk geometry model)',jm,tcl,['test_hltdiff_current_outline.tcl']);
    run('HLT exact Find span and pane search history (headless Text model)',jm,tcl,['test_hltdiff_find.tcl']);
    // This suite deliberately repeats the uncached 128-hunk path twelve
    // times and compares the 35k-token reference shape. On a throttled
    // cloud runner the unchanged test passed all 1145 assertions in
    // 179s after two observed 120s timeouts. Keep every assertion and
    // a finite suite-specific ceiling; timings are informational.
    run('HLT exact rendered merge choice material location (headless model)',jm,tcl,['test_hltdiff_rendered_choice_location.tcl'],{},360000);
    run('HLT passive reference semantic evidence and guarded review (headless model)',jm,tcl,['test_hltdiff_passive_reference_review.tcl']);
} else skipMessages.push('SKIPPED core (explicit --optional-only)');
if (flags.includes('--browser')) {
    category='browser';
    run('Headless browser, webview and standalone',web,process.execPath,['test/parity-browser.js'],
        {SPECTRAL_STANDALONE_HTML:path.resolve(web,'../spectralMultiCursor.html'),SPECTRAL_SVG_LAYOUT_FIXTURE:''},120000,'browser');
    run('Native rich layout diff and merged browser preview',web,process.execPath,['test/fidelity-review-browser.js'],{},120000,'browser');
} else skipMessages.push('SKIPPED browser (add --browser)');
if (flags.includes('--tk')) {
    category='tk';
    const virtual = process.platform === 'linux' && !process.env.DISPLAY;
    run('HLT diff and merge with Tk',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'run_hltdiff_tests.tcl']:['run_hltdiff_tests.tcl']);
    run('Native Tk local passive reference inspector',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_tk_passive_reference_inspector_native.tcl']:['test_tk_passive_reference_inspector_native.tcl']);
    run('Native Tk local passive reference dialog',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_tk_reference_local_ui_native.tcl']:['test_tk_reference_local_ui_native.tcl']);
    run('Native Tk SIP source and sidecar parity',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_sip_tk_native_anchors.tcl']:['test_sip_tk_native_anchors.tcl']);
    run('Native Tk protected-rich state',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_sip_tk_native_protected_state.tcl']:['test_sip_tk_native_protected_state.tcl']);
    run('Native Tk SIP candidate HLT and local Save persistence',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_sip_tk_native_persistence.tcl']:['test_sip_tk_native_persistence.tcl']);
    run('Native Tk literal HLT roundtrip',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_tk_native_hlt_literal.tcl']:['test_tk_native_hlt_literal.tcl']);
    run('Native Tk image semantic metadata HLT roundtrip',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_tk_native_image_alt.tcl']:['test_tk_native_image_alt.tcl']);
    run('Native Tk v2 local image transaction and HLT persistence',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_tk_native_v2_image_transaction.tcl']:['test_tk_native_v2_image_transaction.tcl'],{},360000,'tk');
    run('Native Tk actual local note revision guard',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_tk_native_local_note_guard.tcl']:['test_tk_native_local_note_guard.tcl']);
    run('Native Tk local annotation navigator',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_tk_annotation_inventory.tcl','--native']:['test_tk_annotation_inventory.tcl','--native']);
    run('Native Tk offline annotation candidate restore',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_hlt_offline_annotate.tcl','--native']:['test_hlt_offline_annotate.tcl','--native']);
    run('Native Tk literal STXT archive and restore',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_tk_native_stxt_literal.tcl']:['test_tk_native_stxt_literal.tcl']);
    run('Native Tk ordinary source save byte fidelity',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_tk_source_save.tcl','--native']:['test_tk_source_save.tcl','--native']);
    run('Native Tk exact opened source and companion guard',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_tk_source_guard.tcl','--native']:['test_tk_source_guard.tcl','--native']);
    run('Native Tk exact rich search formatting span',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_tk_search_format_span.tcl','--native']:['test_tk_search_format_span.tcl','--native']);
    run('Native Tk bounded double-click whole-word highlighting',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_tk_doubleclick_bulk.tcl','--native']:['test_tk_doubleclick_bulk.tcl','--native']);
    run('Native Tk current document search arrow navigation',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_tk_search_navigation.tcl','--native']:['test_tk_search_navigation.tcl','--native']);
    run('Native Tk original document search result action guard',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_tk_search_result_binding.tcl','--native']:['test_tk_search_result_binding.tcl','--native']);
    run('Native Tk HLT large alignment padding and inline budget',jm,virtual?'xvfb-run':tcl,
        virtual?['-a',tcl,'test_hltdiff_inline_budget.tcl','--native']:['test_hltdiff_inline_budget.tcl','--native']);
} else skipMessages.push('SKIPPED Tk GUI (add --tk)');
if (flags.includes('--host')) {category='host';run('VS Code extension host',web,process.execPath,['test/run-host.js'],{},180000,'host');}
else skipMessages.push('SKIPPED VS Code (add --host)');
const {createHash}=require('node:crypto'),hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const labels=new Set(plan.map(x=>x.label));
if(labels.size!==plan.length)failUsage('Internal suite label duplicate.');
for(const label of selectedLabels)if(!labels.has(label))failUsage('Unknown or unrequested suite label: '+JSON.stringify(label)+'. Use --list with appropriate optional flags.');
const selected=selectedLabels.length?plan.filter(x=>selectedLabels.includes(x.label)):plan;
if(!selected.length)failUsage('No suites selected.');
const planView={format:'spectral-suite-plan-v1',platform:process.platform,arch:process.arch,node:process.version,flags:spectralFlags,scope:selectedLabels.length?'explicit-subset':optionalOnly?'optional-only':'requested-matrix',
    totalRequested:plan.length,totalSelected:selected.length,suites:selected.map(x=>({label:x.label,category:x.category,kind:x.kind}))};
const planSha256=hash(JSON.stringify(planView));
if(planOnly){
    if(flags.includes('--plan-json'))console.log(JSON.stringify({...planView,planSha256},null,2));
    else{console.log('No tests run. Requested plan '+planSha256+' ('+selected.length+'/'+plan.length+' suite(s))');for(const s of selected)console.log(s.category+' · '+s.label);}
}else{
    console.log(process.platform,process.arch,process.version);
    if(flags.includes('--receipt-json'))console.log('SPECTRAL_MATRIX_PLAN '+JSON.stringify({...planView,planSha256}));
    if(selectedLabels.length)console.log('EXPLICIT SUBSET '+selected.length+'/'+plan.length+' requested suites; not a full matrix pass.');
    for(const s of selected){
        const start=Date.now(),status=s.kind==='web-shards'?runWebShards():executeSuite(s.label,s.cwd,s.command,s.args,s.env,s.timeout,s.optionalKind);
        outcomes.push({label:s.label,category:s.category,status,durationMs:Math.max(0,Date.now()-start),planSha256});
        if(flags.includes('--receipt-json'))console.log('SPECTRAL_SUITE_OUTCOME '+JSON.stringify(outcomes.at(-1)));
    }
    for(const line of skipMessages)console.log(line);
    console.log('\nSuites passed',passed,'failed',failed,'blocked',blocked);
    if(flags.includes('--receipt-json'))console.log('SPECTRAL_MATRIX_RECEIPT '+JSON.stringify({format:'spectral-suite-receipt-v1',planSha256,scope:planView.scope,totalRequested:plan.length,totalSelected:selected.length,
        passed,failed,blocked,outcomes,notice:'Suite outcomes for this invocation only; plan digest binds labels/platform, not release bytes. A subset is not a full verification.'}));
    process.exitCode = failed ? 1 : blocked ? 2 : 0;
}

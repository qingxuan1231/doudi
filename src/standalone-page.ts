export function standalonePage(routePrefix: string): string {
  return String.raw`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Doubao Local Bridge · 豆地</title>
<style>
:root{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:#20262c;background:#f5f7f9;line-height:1.6}
*{box-sizing:border-box}body{margin:0}main{max-width:920px;margin:36px auto;padding:0 20px}h1{font-size:25px;margin:0 0 6px}h2{font-size:17px;margin:0 0 14px}.muted,.note{color:#687178;font-size:13px}.card{background:#fff;border:1px solid #e0e4e8;border-radius:12px;padding:20px;margin-top:18px}code,pre{font-family:ui-monospace,SFMono-Regular,Consolas,monospace}code{overflow-wrap:anywhere}button,input,select{font:inherit}select{border:1px solid #cfd5db;border-radius:7px;padding:6px 9px;background:#fff;color:#20262c}button{border:1px solid #cfd5db;border-radius:7px;background:#fff;padding:6px 12px;cursor:pointer;color:inherit}button:hover{border-color:#5686fe}button.primary{background:#376fec;border-color:#376fec;color:#fff}input[type=text]{width:min(300px,100%);border:1px solid #cfd5db;border-radius:7px;padding:7px 10px;background:#fff;color:#20262c}.actions{display:flex;gap:9px;align-items:center;flex-wrap:wrap}.row{display:flex;gap:10px;align-items:center;padding:10px 0;border-top:1px solid #edf0f2}.row:first-child{border-top:0}.row .grow{flex:1;min-width:0}.tag{font-size:12px;color:#687178}.model-name{flex:1}.error{white-space:pre-wrap;color:#b42318;margin:14px 0 0}.success{color:#18794e}#toast{position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:99;max-width:min(680px,92vw);padding:10px 16px;border-radius:9px;font-size:14px;box-shadow:0 6px 20px rgba(0,0,0,.16);white-space:pre-wrap;pointer-events:none}#toast.ok{background:#e6f4ea;color:#18794e}#toast.err{background:#fdecea;color:#b42318}button:disabled{opacity:.55;cursor:default}.pill{display:inline-block;padding:0 6px;border:1px solid;border-radius:6px;font-size:12px;line-height:18px;white-space:nowrap}.pill.price{color:#18794e;border-color:#9ed4b4;background:#f0faf4}.pill.tag{color:#2f5fd0;border-color:#b3c8f5;background:#f0f5ff}.endpoint{padding:10px 12px;background:#eef2f7;border-radius:7px;margin-top:12px}.login-status{margin:12px 0 0;color:#58616a}.empty{color:#687178;padding:10px 0}footer{margin:22px 0;color:#687178;font-size:12px}@media(prefers-color-scheme:dark){:root{color:#e5e9ed;background:#14171a}.card,button,input[type=text],select{background:#1d2125;border-color:#373d43;color:#e5e9ed}.muted,.note,.tag,.empty,footer{color:#a1a9b1}.row{border-color:#30353a}.endpoint{background:#252b31}button.primary{background:#4678e8;border-color:#4678e8}.login-status{color:#b0b7be}.error{color:#ff8f86}.success{color:#6bd39f}#toast.ok{background:#1e3226;color:#6bd39f}#toast.err{background:#3c211d;color:#ff8f86}.pill.price{color:#6bd39f;border-color:#2f5d46;background:#16241c}.pill.tag{color:#9ab8f5;border-color:#33477a;background:#1a2333}}
</style>
</head>
<body><div id="toast" role="status" hidden></div><main>
<h1>Doubao Local Bridge</h1>
<div class="muted">豆地 DouDi · 豆包账号本地代理 · OpenAI / Anthropic 兼容接口</div>
<section class="card">
<h2>本地 AI 接入</h2>
<div>按所选协议，复制对应的 Base URL 填入客户端：</div>
<div class="endpoint"><strong>OpenAI Chat Completions</strong>（DSH、NextChat 等，「API 协议」选 OpenAI）：<br><code id="endpoint-openai"></code> <button class="copy-btn" data-target="endpoint-openai">复制</button><br><span class="note">客户端会自动拼 /v1/chat/completions 和 /v1/models；不要选 OpenAI Responses</span></div>
<div class="endpoint"><strong>Anthropic Messages</strong>（Claude Code、DSH 等，「API 协议」选 Anthropic Messages）：<br><code id="endpoint-anthropic"></code> <button class="copy-btn" data-target="endpoint-anthropic">复制</button><br><span class="note">客户端会自动拼 /v1/messages</span></div>
<p class="note">⚠️ 不要再在地址后手动加 <code>/chat/completions</code>、<code>/messages</code> 或 <code>/models</code>——多加一段就会 404。仅监听 127.0.0.1。若启动时设置了 DOUBAO_DOCK_API_KEY，客户端必须填写相同 Key；未设置时可填任意非空字符串以满足部分客户端的必填校验。</p>
</section>
<section class="card">
<h2>豆包账号</h2>
<p class="note">可先读取本机豆包/豆包工作当前登录的账号，再确认导入；也可以打开独立官方浏览器登录。凭据不会显示在页面上。模型调用可能消耗账号额度。</p>
<div class="actions" style="margin-bottom:10px"><label for="client"><strong>签名客户端</strong></label><select id="client"><option value="auto">自动（优先豆包工作）</option><option value="doubao-work">豆包工作</option><option value="doubao">豆包</option></select><span id="client-status" class="note"></span></div>
<div class="actions"><button id="detect" class="primary">读取本地客户端当前账号</button></div>
<div id="local" class="login-status">尚未检测本地客户端。</div>
<div class="actions" style="margin-top:12px"><button id="restart-local" class="primary" hidden>退出并重启（带调试端口）</button><button id="import-local" hidden>确认导入这个账号</button></div>
<div class="actions" style="margin-top:16px"><input id="label" type="text" maxlength="80" placeholder="账号备注（可选）"><button id="add">使用浏览器添加账号</button><button id="cancel">取消登录</button></div>
<p class="note">点击浏览器添加后，请查看任务栏是否出现新的 Chrome/Edge 窗口。如提示缺少工作请求身份，请在该窗口切到「工作」并手动发送一条消息。</p>
<div id="login" class="login-status"></div>
<div id="accounts"></div>
</section>
<section class="card">
<h2>额度与签到</h2>
<div class="actions"><button id="refresh-quota">刷新所有账号额度</button><button id="checkin-all">一键签到</button><label><input id="auto-checkin" type="checkbox"> 自动签到</label></div>
<p class="note">额度来自各账号当前登录态。「一键签到」会对所有账号执行真实签到并领取当日奖励；自动签到开启后则每天自动执行。是否可签到及奖励由豆包活动和账号状态决定。</p>
<div id="quota-summary" class="login-status">尚未读取额度。</div>
<div id="quota-accounts"></div>
</section>
<section class="card">
<h2>模型</h2>
<div class="actions"><button id="discover">同步在线模型</button><button id="save" class="primary">保存启用配置</button></div>
<p class="note">只有启用的模型会出现在本地 AI 客户端。订阅专享模型仍需账号本身具备权限。带推理档位的模型可在行内选择默认推理强度；调用方未传 reasoning_effort 时按该选择生效，传了则以调用方为准。</p>
<div id="models"></div>
</section>
<pre id="message" class="error" role="status"></pre>
<footer id="storage"></footer>
</main>
<script>
const prefix=${JSON.stringify(routePrefix)};
let state;
let quotaSummary={accounts:{}};
let watching=false;
let clientChanging=false;
const byId=id=>document.getElementById(id);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let toastTimer;
function message(text,ok){const node=byId('message');node.textContent=text||'';node.className=ok?'success':'error';const toast=byId('toast');clearTimeout(toastTimer);if(!text){toast.hidden=true;return}toast.textContent=text;toast.hidden=false;toast.className=ok?'ok':'err';if(ok)toastTimer=setTimeout(()=>{toast.hidden=true},6000)}
async function api(path,body){
  const url=path.startsWith('/local/')?path:prefix+path;
  let response;
  try{response=await fetch(url,body===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})}
  catch{throw new Error('无法连接本地服务。服务可能已停止或页面来自旧进程；请重新启动服务并重新打开 '+location.origin+'。')}
  let data;
  try{data=await response.json()}catch{throw new Error('本地服务返回了无法识别的响应（HTTP '+response.status+'），请重新打开管理页。')}
  if(!response.ok)throw new Error(data.error?.message||data.error||'请求失败（HTTP '+response.status+'）');
  return data;
}
function renderClient(){
  if(!state.client)return;
  if(!clientChanging)byId('client').value=state.client.client;
  const name={auto:'自动（优先豆包工作）','doubao-work':'豆包工作',doubao:'豆包'}[state.client.client]||state.client.client;
  byId('client-status').textContent='当前：'+name+' · 调试端口 '+state.client.port+'。两个同时运行时请明确选择；切换只影响后续操作。';
}
function renderLogin(login){
  byId('login').textContent=login?login.message||login.state:'';
}
function renderAccounts(){
  const root=byId('accounts');root.replaceChildren();
  if(!state.accounts.length){const empty=document.createElement('div');empty.className='empty';empty.textContent='尚未添加账号。';root.append(empty);return}
  for(const account of state.accounts){
    const row=document.createElement('div');row.className='row';
    const info=document.createElement('div');info.className='grow';
    const name=document.createElement('div');name.textContent=account.label+(account.id===state.activeAccountId?'（当前）':'');
    const detail=document.createElement('div');detail.className='tag';detail.textContent=[account.clientKind==='doubao'?'豆包（个人）':'豆包工作',account.identity?.nickname,account.health?.state,account.health?.message].filter(Boolean).join(' · ')||'已保存本机会话';
    info.append(name,detail);
    const use=document.createElement('button');use.textContent=account.id===state.activeAccountId?'同步到豆包':'使用并同步';use.onclick=()=>run(async()=>{await api('/accounts/activate',{id:account.id,syncDesktop:true});await refresh();message('账号已选择并同步。',true)});
    row.append(info,use);root.append(row);
  }
}
function renderModels(){
  const root=byId('models');root.replaceChildren();
  if(!state.models.length){const empty=document.createElement('div');empty.className='empty';empty.textContent=state.accounts.length?'尚未同步模型，请点击“同步在线模型”。':'添加账号后可同步模型。';root.append(empty);return}
  for(const model of state.models){
    const row=document.createElement('label');row.className='row';
    const enabled=document.createElement('input');enabled.type='checkbox';enabled.checked=model.enabled;enabled.dataset.modelId=model.id;
    const name=document.createElement('span');name.className='model-name';name.textContent=model.name;
    const id=document.createElement('code');id.className='tag';id.textContent=model.id;id.title='模型 ID（豆包工作菜单的固定内部标识，日期后缀不随版本更新变化；当前版本见版本标签）';
    row.append(enabled,name);
    if(model.price){const price=document.createElement('span');price.className='pill price';price.title='计费倍率（相对标准价，来自豆包工作菜单）';price.textContent=model.price;row.append(price)}
    if(model.badge){const badge=document.createElement('span');badge.className='pill tag';badge.title='豆包工作菜单下发的版本/状态标签';badge.textContent=model.badge;row.append(badge)}
    row.append(id);
    if(model.reasoningLevels?.length){
      const effort=document.createElement('select');effort.dataset.modelId=model.id;effort.title='默认推理强度（调用方未指定 reasoning_effort 时生效）';
      const current=model.defaultReasoningEffort||model.reasoningLevels.at(-1)?.id;
      for(const level of model.reasoningLevels){const option=document.createElement('option');option.value=level.id;option.textContent='推理'+level.name;if(level.id===current)option.selected=true;effort.append(option)}
      row.append(effort);
    }
    root.append(row);
  }
}
function collectModels(){
  const checked=new Map([...document.querySelectorAll('#models input[data-model-id]')].map(input=>[input.dataset.modelId,input.checked]));
  const efforts=new Map([...document.querySelectorAll('#models select[data-model-id]')].map(select=>[select.dataset.modelId,select.value]));
  return state.models.map(model=>({...model,enabled:checked.get(model.id)??model.enabled,...(efforts.has(model.id)?{defaultReasoningEffort:efforts.get(model.id)}:{})}));
}
function amount(value){return typeof value==='number'&&Number.isFinite(value)?new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(value):'—'}
function renderQuotas(){
  const quotas=state.accounts.map(account=>quotaSummary.accounts?.[account.id]).filter(Boolean);
  const totals=quotas.reduce((sum,quota)=>{sum.available+=quota.available||0;sum.expiringSoon+=quota.expiringSoon||0;return sum},{available:0,expiringSoon:0});
  const latest=quotas.map(quota=>quota.updatedAt).filter(Boolean).sort().at(-1);
  byId('quota-summary').textContent=quotas.length?'全部账号：可用 '+amount(totals.available)+' · 即将过期 '+amount(totals.expiringSoon)+(latest?' · 更新于 '+new Date(latest).toLocaleString():''):'尚未刷新额度。点击“刷新所有账号额度”获取。';
  byId('auto-checkin').checked=Boolean(state.autoCheckin);
  const root=byId('quota-accounts');root.replaceChildren();
  for(const account of state.accounts){
    const quota=quotaSummary.accounts?.[account.id];
    const row=document.createElement('div');row.className='row';
    const info=document.createElement('div');info.className='grow';
    const name=document.createElement('div');name.textContent=account.label+(quota?.planName?' · '+quota.planName:'');
    const detail=document.createElement('div');detail.className='tag';
    const windows=quota?.windows?.map(item=>item.name+'：剩余 '+amount(item.remaining)+(item.total===undefined?'':' / '+amount(item.total))+(item.unit?' '+item.unit:'')).join('；');
    const checkin={pending:'今日待签到',already:'今日已签到',unavailable:'今日不可签到',error:'签到状态异常'}[account.checkinCheck?.status]||'签到状态未检查';
    detail.textContent=quota?'可用 '+amount(quota.available)+' · 即将过期 '+amount(quota.expiringSoon)+(windows?' · '+windows:'')+' · '+checkin:'尚无额度数据 · '+checkin;
    info.append(name,detail);row.append(info);root.append(row);
  }
}
function renderLocalDetection(result){
  const restart=byId('restart-local'),button=byId('import-local');
  restart.hidden=!result.restartRequired;button.hidden=true;
  if(result.restartRequired){byId('local').textContent=result.message;message('需要你在页面中确认重启；当前尚未重启客户端。',true);return}
  const account=result.account;
  byId('local').textContent='检测到当前账号：'+account.nickname+'（用户 ID 已核验）'+(result.alreadySaved?'。该账号已保存，可重新导入以更新会话。':'。确认后可导入，不会显示 Cookie。');
  button.hidden=false;button.onclick=()=>run(async()=>{message('正在重新核验并导入当前账号…',true);await api('/local/import',{expectedUserId:account.userId,label:byId('label').value});await refresh();message('本地账号已核验并导入。',true)},'本地账号导入失败');
  message('本地账号检测成功，请核对昵称后确认导入。',true)
}
async function refresh(){state=await api('/state');quotaSummary={accounts:state.quotas||{}};renderClient();renderLogin(state.login);renderAccounts();renderModels();renderQuotas();byId('storage').textContent='本机配置：'+state.configDir;byId('endpoint-openai').textContent=location.origin+'/v1';byId('endpoint-anthropic').textContent=location.origin+'/v1'}
async function watchLogin(){
  if(watching)return;watching=true;
  try{
    for(;;){
      const current=await api('/login/status');const login=current.login||current;renderLogin(login);
      if(login.state!=='starting'&&login.state!=='waiting'){await refresh();if(login.state==='success')message('豆包账号已连接。',true);return}
      await wait(1500);
    }
  }catch(error){message(error.message)}finally{watching=false}
}
let busyButton;
document.addEventListener('click',event=>{if(event.target instanceof Element){const button=event.target.closest('button');if(button)busyButton=button}},true);
async function run(action,label='操作失败'){
  const button=busyButton;busyButton=undefined;
  const previous=button?button.textContent:undefined;
  if(button){button.disabled=true;button.textContent='处理中…'}
  try{message('正在处理…',true);await action();if(byId('message').textContent==='正在处理…')message('',true)}
  catch(error){message(label+'：'+error.message)}
  finally{if(button){button.disabled=false;button.textContent=previous}}
}
byId('client').onchange=event=>{
  const client=event.currentTarget.value;clientChanging=true;byId('client').disabled=true;
  byId('restart-local').hidden=true;byId('import-local').hidden=true;byId('local').textContent='客户端选择已变更，请重新检测当前账号。';
  run(async()=>{try{await api('/client/settings',{client});await refresh();message('签名客户端已切换；后续检测、模型同步、额度和对话均使用新选择。',true)}finally{clientChanging=false;byId('client').disabled=false;await refresh()}},'客户端设置失败');
};
byId('detect').onclick=()=>run(async()=>{
  message('正在只读检测本机豆包客户端，不会自动重启。',true);
  const result=await api('/local/detect',{});renderLocalDetection(result)
},'本地账号检测失败');
let restartBusy=false;
byId('restart-local').onclick=()=>run(async()=>{
  if(state.client?.client==='auto')throw new Error('请先在上方明确选择“豆包工作”或“豆包”，再重启所选客户端。');
  if(restartBusy)throw new Error('已有一次重启正在进行，请等待其结束。');
  const restart=byId('restart-local');restartBusy=true;restart.disabled=true;
  let left=60;const label=()=>{restart.textContent='重启进行中，请等待 '+left+' 秒…'};label();
  const timer=setInterval(()=>{left--;label();if(left<=0)clearInterval(timer)},1000);
  try{
    const name=state.client?.client==='doubao-work'?'豆包工作':'豆包';
    message('正在只退出并重启'+name+'（端口 '+state.client.port+'），另一个客户端不会被关闭。请稍候。',true);
    const result=await api('/local/restart',{confirm:true});renderLocalDetection(result);if(!result.restartRequired)message('客户端已带调试签名端口重启，账号检测完成。',true)
  }finally{clearInterval(timer);restart.disabled=false;restart.textContent='退出并重启（带调试端口）';restartBusy=false}
},'客户端重启失败');
byId('add').onclick=()=>run(async()=>{message('正在启动独立登录浏览器，请查看任务栏中的 Chrome/Edge 窗口…',true);const result=await api('/login/start',{label:byId('label').value});renderLogin(result.login||result);message('登录窗口已启动；完成页面登录后，这里会自动更新状态。',true);await watchLogin()},'无法启动登录');
byId('cancel').onclick=()=>run(async()=>{await api('/login/cancel',{});await refresh();message('已取消本次登录。',true)},'取消登录失败');
byId('discover').onclick=()=>run(async()=>{message('正在通过签名客户端同步在线模型，请稍候…',true);await api('/models/discover',{});await refresh();message('模型目录已同步。',true)},'模型同步失败');
byId('refresh-quota').onclick=()=>run(async()=>{message('正在刷新所有账号额度，不会执行签到。',true);await api('/quotas/refresh',{});await refresh();message('额度刷新完成。',true)},'额度刷新失败');
byId('checkin-all').onclick=()=>run(async()=>{
  if(!confirm('将对所有账号执行真实签到并领取今日奖励，确定继续？'))return;
  message('正在逐个账号签到，请稍候…',true);
  const result=await api('/checkin/all',{});
  await refresh();
  const extra=(result.reviewCount||result.blockedCount)?' · 需核对 '+((result.reviewCount||0)+(result.blockedCount||0)):'';
  message('一键签到完成：成功 '+result.succeeded+' · 失败 '+result.failed+' · 无活动 '+result.skipped+extra+'。',true)
},'一键签到失败');
byId('auto-checkin').onchange=event=>{const enabled=event.currentTarget.checked;run(async()=>{await api('/checkin/settings',{enabled});await refresh();message(enabled?'自动签到已开启。':'自动签到已关闭。',true)},'签到设置失败')};
byId('save').onclick=()=>run(async()=>{
  const models=collectModels();
  await api('/models/save',{models,expectedRevision:state.modelRevision,expectedAccountId:state.activeAccountId});await refresh();message('模型配置已保存（含各模型默认推理强度）。',true)
},'模型保存失败');
document.querySelectorAll('.copy-btn').forEach(btn=>{btn.onclick=async()=>{const text=byId(btn.dataset.target).textContent;try{await navigator.clipboard.writeText(text);message('已复制：'+text,true)}catch{const ta=document.createElement('textarea');ta.value=text;document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();message('已复制：'+text,true)}}});
run(async()=>{await refresh();if(['starting','waiting'].includes(state.login?.state))await watchLogin()});
</script></body></html>`
}

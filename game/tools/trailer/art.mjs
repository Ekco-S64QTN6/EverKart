import fs from 'node:fs';
import { launch } from '../browser.mjs';
import path from 'node:path';

const out = process.argv[2] || 'work/trailer2';
fs.mkdirSync(out, { recursive: true });
const data = f => fs.readFileSync(f).toString('base64');
const browser = await launch({width:1920,height:1080});
try {
const page = await browser.newPage();
await page.setContent(`<style>
@font-face{font-family:Cin;src:url(data:font/woff2;base64,${data('game/node_modules/@fontsource/cinzel/files/cinzel-latin-800-normal.woff2')})}
@font-face{font-family:Sans;src:url(data:font/woff2;base64,${data('game/node_modules/@fontsource/alegreya-sans/files/alegreya-sans-latin-700-normal.woff2')})}
*{box-sizing:border-box}body{margin:0;font:40px Sans;color:#fffadd;overflow:hidden}
section{width:1920px;height:1080px;position:relative;text-align:center}
.logo{font:235px/1 Cin;letter-spacing:-12px;transform:skew(-9deg);display:inline-block;padding:0 46px 14px;
background:linear-gradient(#fff 16%,#ffedac 36%,#f4bb45 54%,#ac5709 55%,#eb9d1d 65%,#ffe58a 84%);-webkit-text-stroke:2.6px #ffdf86;
color:transparent;background-clip:text;filter:drop-shadow(0 5px #5e2106) drop-shadow(0 8px #1c0d06) drop-shadow(1px 8px 22px #080402)}
.run{height:100%;background:linear-gradient(0deg,#09091aee,transparent 64%);padding-top:620px}
.run .logo{font-size:175px;letter-spacing:-7px}
.end{background:radial-gradient(ellipse at 50% 50%,#291102b0 0%,#090917de 66%,#00010afb 100%);height:100%;padding-top:95px}
img{height:253px;filter:drop-shadow(0 9px 18px #000)}
.lock{margin-top:-8px}
.rule{display:flex;align-items:center;justify-content:center;gap:21px;text-shadow:0 4px 10px black;letter-spacing:11px;text-transform:uppercase;font-size:47px;line-height:1;margin:6px auto 0}
.rule:before,.rule:after{content:'';width:200px;height:3px;display:block;background:linear-gradient(90deg,transparent,#eeb34d)}
.rule:after{transform:scaleX(-1)}
.end .rule{font-size:43px;letter-spacing:8px}
.url{font-size:52px;letter-spacing:2px;margin:74px 0 10px;color:white}
.note{font:35px Sans;letter-spacing:1px;color:#ffcf77}
.small{font:26px Sans;color:#e6ddd1;position:absolute;width:100%;bottom:37px}
.info{background:radial-gradient(ellipse 1090px 380px at 12% 88%,#030312ed,#05061785 55%,transparent);height:100%;display:flex;align-items:flex-start;flex-direction:column;justify-content:flex-end;padding:0 0 102px 105px;text-shadow:0 4px 14px #030309,0 2px 3px #000}
.tag{display:flex;align-items:center;gap:19px;font:36px Sans;letter-spacing:8px;color:#ffcf66;text-transform:uppercase;margin-left:10px}
.tag:before{content:'';display:block;width:97px;height:32px;transform:skew(-20deg);background:conic-gradient(#ffbd47 0 25%,transparent 0 50%,#ffbd47 0 75%,transparent 0) 0/32px 32px;}
h2{font:84px/1.17 Cin;margin:9px 0 0;letter-spacing:-2px;transform:skew(-6deg);color:#fff8db}
.count{position:absolute;left:112px;top:100px;display:flex;flex-direction:column;align-items:center;filter:drop-shadow(0px 6px 12px #0009)}
.digit{width:154px;height:154px;background:linear-gradient(35deg,#120b20f7,#41111bed);color:#ffcf55;border:4px solid #f7bc4c;box-shadow:inset 0 0 0 8px #251008,inset 0 0 0 10px #e6ad4766;display:grid;place-items:center;border-radius:100%;font:100px/1 Cin;padding-bottom:12px;text-shadow:0 4px #5d2606;transform:skew(-6deg)}
.lights{margin:19px 0;display:flex;gap:16px}.lights i{height:22px;width:22px;background:#331626;border:2px solid #fec35f93;border-radius:100%}.lights .on{background:#ffe29b;box-shadow:0 0 15px 5px #ff6d00}
.thumb{background:linear-gradient(90deg,#0e0918eb,transparent 79%);display:flex;align-items:flex-start;justify-content:center;flex-direction:column;padding-left:50px;height:100%}
.thumb .logo{font-size:186px;letter-spacing:-8px}
.thumb .rule{font-size:53px;margin:22px 0 0 50px;letter-spacing:6px}
.thumb .rule:before,.thumb .rule:after{width:100px}
</style><section></section>`);
const logo = '<div class="logo">EverKart</div>';
const imgs = {
  title: '<div class="run">'+logo+'<div class="rule">Race Norrath</div></div>',
  end: `<div class="end"><img src="data:image/png;base64,${data('game/brand/icon.png')}"><div class="lock">${logo}</div><div class="rule">Free on Windows &amp; Linux</div><div class="url">github.com/Ekco-S64QTN6/EverKart</div><div class="note">Requires your own EverQuest game files</div><div class="small">A fan project unaffiliated with Daybreak Game Company LLC</div></div>`,
  thumb: '<div class="thumb">'+logo+'<div class="rule">Plane of Sky</div></div>',
};
for (let i=1;i<=3;i++) imgs['tick'+i]=`<div class="count"><div class="digit">${i}</div><div class="lights">${[1,2,3].map(n=>'<i class="'+(n<=4-i?'on':'')+'"></i>').join('')}</div></div>`;
for(const [key,slug,title] of [
 ['zone','Across Norrath','18 Courses'],
 ['sky','New course','Plane of Sky'],
 ['riders','Choose your ride','49 Racers'],
 ['split','Split screen','2–4 Players'],
 ['online','Online racing','Up to 8 Players'],
 ['magic','Cast on the move','EverQuest Spells'],
]) imgs[key]=`<div class="info"><div class="tag">${slug}</div><h2>${title}</h2></div>`;
for(const [key,html] of Object.entries(imgs)){
 await page.evaluate(async h=>{document.querySelector('section').innerHTML=h;await Promise.all([...document.images].map(i=>i.decode()));await document.fonts.ready;},html);
 await page.screenshot({path:path.join(out,key+'.png'),omitBackground:true});
}
}finally{await browser.close()}

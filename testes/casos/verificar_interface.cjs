// Verificação automatizada da interface (CT-058 e CT-059). Uso: node verificar_interface.cjs <pasta de saída>
// Requer o sistema em http://localhost:8080 (após o seed) e o pacote playwright (npm i playwright).
const { chromium } = require("playwright");
const fs = require("fs");
const OUT = process.argv[2];
const BASE = "http://localhost:8080";
const log = [];
const L = (m) => { const t = new Date().toLocaleTimeString("pt-BR"); log.push(`${t} ${m}`); console.log(`${t} ${m}`); };
function lum(r,g,b){const f=c=>{c/=255;return c<=0.03928?c/12.92:Math.pow((c+0.055)/1.055,2.4)};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b)}
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  const auditoria = async (nome) => {
    const r = await p.evaluate(() => {
      const nomeAcessivel = (el) => {
        const aria = el.getAttribute("aria-label") || el.getAttribute("aria-labelledby");
        if (aria) return aria;
        if (el.id) { const l = document.querySelector(`label[for="${el.id}"]`); if (l && l.textContent.trim()) return l.textContent.trim(); }
        const lp = el.closest("label"); if (lp && lp.textContent.trim()) return lp.textContent.trim();
        if (el.title) return el.title;
        if (el.tagName === "BUTTON" || el.tagName === "A") return el.textContent.trim();
        if (el.placeholder) return "(só placeholder) " + el.placeholder;
        return "";
      };
      const sem = [];
      document.querySelectorAll("button, a, input, select, textarea").forEach((el) => {
        if (el.type === "hidden") return;
        const n = nomeAcessivel(el);
        if (!n || n.startsWith("(só placeholder)") || !/[A-Za-zÀ-ÿ]{2,}/.test(n)) sem.push({ tag: el.tagName.toLowerCase(), tipo: el.type || "", texto: (el.outerHTML || "").slice(0, 110), nome: n });
      });
      const imgs = [...document.querySelectorAll("img")].filter((i) => !i.alt && i.getAttribute("role") !== "presentation").length;
      const rolagemH = document.documentElement.scrollWidth > window.innerWidth + 1;
      const lang = document.documentElement.lang;
      return { sem, imgs, rolagemH, lang, total: document.querySelectorAll("button, a, input, select, textarea").length };
    });
    L(`[${nome}] controles: ${r.total}; sem nome acessível: ${r.sem.length}; img sem alt: ${r.imgs}; lang="${r.lang}"; rolagem horizontal da página: ${r.rolagemH}`);
    r.sem.forEach((s) => L(`   - <${s.tag}${s.tipo ? " type=" + s.tipo : ""}> ${s.nome ? s.nome : "SEM NOME"} :: ${s.texto}`));
    return r;
  };
  const contraste = async (nome) => {
    const r = await p.evaluate(() => {
      function parse(c){const m=c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);return m?[+m[1],+m[2],+m[3],m[4]===undefined?1:+m[4]]:null}
      function fundo(el){let e=el;while(e){const c=parse(getComputedStyle(e).backgroundColor);if(c&&c[3]>0.9)return c;e=e.parentElement}return [255,255,255,1]}
      const f=c=>{c/=255;return c<=0.03928?c/12.92:Math.pow((c+0.055)/1.055,2.4)};
      const L=(c)=>0.2126*f(c[0])+0.7152*f(c[1])+0.0722*f(c[2]);
      const out=[];
      const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
      const vistos=new Set();
      while(walker.nextNode()){const n=walker.currentNode;if(!n.textContent.trim())continue;const el=n.parentElement;if(!el||vistos.has(el))continue;vistos.add(el);
        const cs=getComputedStyle(el);if(cs.visibility==="hidden"||cs.display==="none")continue;const r=el.getBoundingClientRect();if(!r.width||!r.height)continue;
        const fg=parse(cs.color),bg=fundo(el);if(!fg)continue;
        let grad=false;{let e=el;while(e){if(getComputedStyle(e).backgroundImage!=='none'){grad=true;break}e=e.parentElement}}const l1=L(fg),l2=L(bg);const ratio=(Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
        const px=parseFloat(cs.fontSize),bold=parseInt(cs.fontWeight)>=700;const grande=px>=24||(px>=18.66&&bold);const min=grande?3:4.5;
        if(grad||ratio<min)out.push({grad,fg,txt:n.textContent.trim().slice(0,40),ratio:Math.round(ratio*100)/100,min,px,cor:cs.color,fundo:`rgb(${bg[0]},${bg[1]},${bg[2]})`,rect:{x:Math.max(0,r.x),y:Math.max(0,r.y),w:Math.min(r.width,1280),h:r.height}})}
      return out;
    });
    // fundo com gradiente: mede o pixel real atrás do texto
    const png = require('child_process');
    const vh=p.viewportSize().height;
    for (const x of r.filter(x=>x.grad && x.rect.y+x.rect.h<=vh && x.rect.w>0)) {
      const color0 = await p.evaluate(()=>0);
      await p.addStyleTag({content:'*{color:transparent!important;text-shadow:none!important}'}).then(async h=>{
        const buf = await p.screenshot({clip:{x:x.rect.x,y:x.rect.y,width:Math.max(1,x.rect.w),height:Math.max(1,x.rect.h)}});
        await h.evaluate(e=>e.remove());
        const px = await p.evaluate(async (b64)=>{const img=new Image();img.src='data:image/png;base64,'+b64;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const g=c.getContext('2d');g.drawImage(img,0,0);const d=g.getImageData(0,0,img.width,img.height).data;let r=0,gg=0,b=0,n=0;for(let i=0;i<d.length;i+=4){r+=d[i];gg+=d[i+1];b+=d[i+2];n++}return [r/n,gg/n,b/n]}, buf.toString('base64'));
        const f=c=>{c/=255;return c<=0.03928?c/12.92:Math.pow((c+0.055)/1.055,2.4)};
        const Lm=c=>0.2126*f(c[0])+0.7152*f(c[1])+0.0722*f(c[2]);
        const l1=Lm(x.fg),l2=Lm(px);x.ratio=Math.round((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05)*100)/100;
        x.fundo=`rgb(${px.map(Math.round).join(',')}) (medido na tela)`;
      });
    }
    const ruins=r.filter(x=>x.ratio<x.min);
    L(`[${nome}] textos abaixo do contraste mínimo WCAG AA: ${ruins.length}`);
    ruins.slice(0,8).forEach((x)=>L(`   - "${x.txt}" ${x.ratio}:1 (mín. ${x.min}:1), ${x.px}px, ${x.cor} sobre ${x.fundo}`));
    return r;
  };
  const login = async (email, senha) => {
    await p.goto(BASE + "/login"); await p.waitForLoadState("networkidle");
    await p.fill('#email', email);
    await p.fill('#senha', senha);
    await p.click('form button'); await p.waitForTimeout(1500);
  };
  L("CT-058: acessibilidade WCAG 2.1 AA (verificação automatizada de nomes acessíveis e contraste), Chrome via Playwright, 1280x800");
  await p.goto(BASE + "/login"); await p.waitForLoadState("networkidle");
  await auditoria("Login"); await contraste("Login");
  await p.screenshot({ path: OUT + "/ct058-login-1280.png" });
  await p.keyboard.press("Tab"); const t1 = await p.evaluate(() => document.activeElement.id || document.activeElement.tagName);
  await p.keyboard.press("Tab"); const t2 = await p.evaluate(() => document.activeElement.id || document.activeElement.tagName);
  await p.keyboard.press("Tab"); const t3 = await p.evaluate(() => document.activeElement.tagName + " '" + document.activeElement.textContent.trim() + "'");
  L(`[Login] teclado: Tab percorre ${t1} -> ${t2} -> ${t3}`);
  await login("ana.souza@email.dev", "Paciente@2026");
  L("Perfil: paciente (ana.souza)");
  const pg = async (rota, nome, arq) => { await p.goto(BASE + rota); await p.waitForLoadState("networkidle"); await p.waitForTimeout(700); await auditoria(nome); await contraste(nome); await p.screenshot({ path: `${OUT}/ct058-${arq}-1280.png` }); };
  await pg("/consultas/nova", "Agendar consulta", "agendar");
  await pg("/notificacoes", "Notificações", "notificacoes");
  await pg("/assistente", "Assistente", "assistente");
  // CT-059
  L("CT-059: ajuste de tela em 1280 px e 390 px");
  for (const [w,h] of [[1280,800],[390,844]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const [rota, nome, arq] of [["/","Início","inicio"],["/consultas/nova","Agendar consulta","agendar"],["/notificacoes","Notificações","notificacoes"],["/assistente","Assistente","assistente"]]) {
      await p.goto(BASE + rota); await p.waitForLoadState("networkidle"); await p.waitForTimeout(600);
      const m = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, viewport: !!document.querySelector('meta[name=viewport]'), menu: !!document.querySelector('.botao-menu') && getComputedStyle(document.querySelector('.botao-menu')).display !== 'none' }));
      L(`[${w}px] ${nome}: largura da página ${m.sw}px para janela de ${m.iw}px -> ${m.sw > m.iw + 1 ? "ROLAGEM HORIZONTAL" : "sem rolagem horizontal"}; botão de menu visível: ${m.menu}`);
      await p.screenshot({ path: `${OUT}/ct059-${arq}-${w}.png`, fullPage: false });
    }
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(BASE + "/login"); await p.waitForLoadState("networkidle");
  const ml = await p.evaluate(() => document.documentElement.scrollWidth); L(`[390px] Login: largura ${ml}px`);
  await p.screenshot({ path: `${OUT}/ct059-login-390.png` });
  await b.close();
  fs.writeFileSync(OUT + "/verificacao-interface-log.txt", log.join("\n"));
})();

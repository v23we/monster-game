'use strict';
(function (MG) {
  const names = { general: '霍金斯将军', soldier: '防空兵 · 二等兵林', mayor: '市长' };
  const campaignBriefs = {
    1: {
      title: '地球暂时需要你',
      description: '市长被外星母舰带走。霍金斯将军正在事发路口请求支援。',
      objective: '完成条件：与联军联手，击落三波入侵飞碟。',
      dialogue: [
        ['general', '大块头，借一步说话。脚留在原地就行，上回你借一步，我们少了一条街。'],
        ['soldier', '报告！市长被吸走前坚持把剪彩用的剪刀带上了。雷达确认，那是他唯一的武器。'],
        ['general', '我们的防空炮正在装填。我看过你把公交车拍上十五楼的录像，想请你现场演示一下。目标换成飞碟。'],
        ['soldier', '长官，刚查了协议，公交车可以算弹药吗？'],
        ['general', '填在「就地取材」那栏。大块头，愿意跟我们联手吗？']
      ],
      radio: [
        ['general', '这是本国动物改造研究所的远距脑波终端。最初是为了让警犬汇报情况，结果它们只汇报食堂几点开门。'],
        ['soldier', '长官，频道测试正常。但它刚才的心声怎么是「这个人有点像路障」？'],
        ['general', '现在我们隔着几条街也能电子通话。飞碟进来了，想敲哪架就敲哪架。有事我从耳机里叫你。']
      ],
      outro: [
        ['general', '谢了，大块头。我们把市区的先遣队清干净了。刚收到母舰信号，它们盯上了世界地标。'],
        ['general', '下次我直接从电台叫你。要是听见两声杂音，那是老夫。要是三声，多半是研究所那条狗在问午饭。']
      ]
    },
    2: {
      title: '拆迁犯改行当保安',
      description: '外星舰队正在逼近地标。联军架好了防护网，等你来接班。',
      objective: '完成条件：击退两波飞碟，守住防护网。',
      dialogue: [
        ['general', '脑波频道测试。大块头，你附近有一座地标。今天请把它留在地图上。'],
        ['soldier', '防护网已经调好。上面写着「请勿触摸」，考虑到是给你用的，我把牌子做成了三层楼高。'],
        ['general', '飞碟专挑防护网下手。两波敌机，全打下来，防护网别归零。能帮我们值这班吗？']
      ],
      outro: [
        ['general', '谢了，大块头。地标还在，守卫部刚问你要不要签个长期合同。我替你问了，有没有楼可以拆。'],
        ['soldier', '母舰信号已经存档。下次有消息，联军从这个频道联系你。']
      ]
    }
  };

  // 每帧只画整数像素。分层脸部、眨眼、口型和呼吸位移共用一套立绘。
  function paintPortrait(canvas, speaker, time, speaking) {
    const g = canvas.getContext('2d');
    const general = speaker === 'general';
    const soldier = speaker === 'soldier';
    const px = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    const shape = (c, ...p) => {
      g.fillStyle = c; g.beginPath(); g.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
      g.closePath(); g.fill();
    };
    px('#101b22', 0, 0, 96, 96);
    for (let y = 4; y < 96; y += 4) px('#192b32', 2, y, 92, 1);
    px('#376a70', 6, 7, 10, 2); px('#376a70', 6, 7, 2, 10);
    px('#376a70', 80, 85, 10, 2); px('#376a70', 88, 77, 2, 10);
    g.save();
    g.translate(0, Math.round(Math.sin(time * 3.1)));
    shape('#080f14', 8, 96, 12, 83, 24, 73, 33, 70, 31, 63, 24, 54, 20, 34, 20, 24, 27, 16, 41, 12, 66, 13, 75, 19, 79, 31, 73, 38, 72, 58, 67, 68, 72, 74, 87, 83, 93, 96);
    shape(general ? '#414f38' : '#354b48', 12, 96, 17, 84, 30, 76, 47, 72, 62, 72, 81, 81, 88, 96);
    shape('#263739', 19, 96, 26, 85, 38, 80, 47, 91, 54, 91, 65, 80, 80, 86, 85, 96);
    shape('#657a55', 27, 80, 37, 74, 47, 84, 44, 91, 36, 85);
    shape('#54674d', 62, 74, 72, 79, 63, 85, 56, 91, 54, 84);
    if (general) {
      px('#b18a49', 19, 83, 15, 4); px('#deb878', 21, 82, 10, 2);
      px('#b18a49', 70, 83, 12, 4); px('#deb878', 72, 82, 8, 2);
      px('#af925b', 63, 92, 10, 3); px('#75a8b3', 64, 92, 2, 2); px('#ad5c49', 68, 92, 2, 2);
    }
    shape('#885648', 27, 34, 36, 26, 62, 26, 70, 34, 71, 49, 67, 65, 59, 77, 43, 77, 32, 69, 28, 54);
    shape('#bf825f', 30, 36, 38, 30, 57, 29, 66, 38, 65, 53, 61, 67, 55, 74, 40, 71, 32, 60);
    shape('#dda181', 34, 37, 42, 33, 59, 35, 61, 41, 57, 51, 59, 55, 52, 58, 42, 55, 37, 59, 34, 52);
    px('#ad6e56', 25, 45, 6, 10); px('#d09873', 25, 46, 3, 6);
    px('#744639', 48, 51, 6, 4); px('#edb18a', 48, 47, 3, 7);
    if (general) {
      shape('#899b98', 28, 54, 33, 58, 37, 57, 45, 58, 50, 56, 59, 58, 68, 53, 65, 66, 61, 73, 53, 80, 43, 78, 36, 74, 31, 67);
      shape('#c9d2c6', 32, 58, 40, 59, 47, 57, 55, 57, 64, 56, 61, 64, 57, 70, 49, 75, 42, 73, 36, 70);
      px('#e5e5d3', 37, 59, 10, 2); px('#e5e5d3', 54, 58, 7, 2);
      px('#b3bdaf', 40, 68, 2, 5); px('#a9b8ac', 51, 70, 2, 5);
    }
    const blink = (time + (soldier ? 0.9 : 0)) % 3.7 > 3.52;
    const open = speaking && Math.floor(time * 19) % 4 !== 0;
    const brow = general ? '#dddcc7' : '#68493b';
    px(brow, 35, 41, 10, 2); px(brow, 54, 40, 10, 2);
    px('#473237', 36, 45, 9, blink ? 1 : 4); px('#473237', 54, 44, 9, blink ? 1 : 4);
    if (!blink) {
      px('#f2e1b9', 37, 45, 6, 2); px('#f2e1b9', 55, 44, 6, 2);
      px('#29413c', 41, 45, 2, 3); px('#29413c', 58, 44, 2, 3);
    }
    px('#513636', 45, general ? 64 : 62, 10, open ? 4 : 1);
    if (open) px('#d19a83', 47, general ? 66 : 64, 6, 1);
    shape('#1a2929', 20, 32, 23, 22, 32, 16, 55, 13, 69, 16, 76, 24, 76, 32, 66, 38, 34, 38, 25, 36);
    shape(general ? '#677754' : '#596b53', 24, 29, 29, 22, 40, 18, 62, 17, 72, 22, 74, 28, 66, 31, 36, 33);
    px('#7d8861', 34, 21, 28, 2);
    shape('#26352f', 25, 31, 38, 29, 62, 28, 72, 29, 76, 33, 67, 38, 41, 37, 30, 38);
    if (general) {
      px('#ac8a4d', 35, 32, 31, 1);
      px('#c6a65f', 50, 23, 6, 6); px('#f2cc79', 52, 22, 2, 7); px('#f2cc79', 49, 25, 8, 2);
    } else {
      px('#3b544f', 30, 25, 39, 3); px('#86a299', 47, 24, 6, 5); px('#c1d7cb', 49, 25, 2, 3);
    }
    px('#24393d', 24, 42, 7, 15); px('#62807b', 25, 44, 4, 8);
    px(speaking ? '#9ae9b6' : '#649480', 26, 46, 2, 4);
    shape('#324c45', 26, 55, 30, 55, 35, 62, 41, 62, 41, 65, 33, 65);
    g.restore();
  }

  const briefSprites = new Map();
  const briefFont = '"Microsoft YaHei UI", "Microsoft YaHei", sans-serif';

  function wrapBriefText(ctx, text, maxWidth) {
    const lines = [];
    let line = '';
    for (const char of text) {
      if (line && ctx.measureText(line + char).width > maxWidth && !/[，。！？、]/u.test(char)) {
        lines.push(line);
        line = '';
      }
      line += char;
    }
    if (line) lines.push(line);
    return lines;
  }

  // 烘焙一张带外壳和指示灯的场景像素浮牌，随后以游戏像素绘制。
  function getBriefSprite(chapter) {
    if (briefSprites.has(chapter)) return briefSprites.get(chapter);
    const brief = campaignBriefs[chapter];
    if (!brief) return null;
    const sprite = document.createElement('canvas');
    const g = sprite.getContext('2d');
    const width = 164;
    g.font = `9px ${briefFont}`;
    const description = wrapBriefText(g, brief.description, width - 30);
    const objective = wrapBriefText(g, brief.objective, width - 30);
    const footerY = 25 + (description.length + objective.length) * 10;
    const height = footerY + 27;
    sprite.width = width;
    sprite.height = height;
    g.textBaseline = 'top';
    const px = (color, x, y, w, h) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
    const text = (color, size, value, x, y, bold = false) => {
      g.font = `${bold ? 'bold ' : ''}${size}px ${briefFont}`;
      g.fillStyle = color;
      g.fillText(value, x, y);
    };

    px('#101522', 3, 9, width - 6, height - 14);
    px('#101522', 8, 4, width - 16, height - 4);
    px('#101522', 0, 22, width, height - 43);
    px('#79856c', 6, 8, width - 12, height - 13);
    px('#aeb991', 10, 5, width - 20, 4);
    px('#354640', 6, height - 10, width - 12, 5);
    px('#3b5048', 2, 23, 6, height - 46);
    px('#3b5048', width - 8, 23, 6, height - 46);
    px('#d4c484', 4, 26, 2, 7);
    px('#d4c484', width - 6, 26, 2, 7);
    px('#283b36', 10, 10, width - 20, height - 21);
    px('#0e2029', 12, 11, width - 24, height - 25);
    px('#26434a', 15, 24, width - 30, 1);

    // 机壳顶部的灯和底部的两个推进口。
    px('#455d54', 15, 1, 19, 4);
    px('#5bdcb2', 18, 1, 9, 2);
    px('#9effbc', 18, 1, 4, 1);
    for (const x of [26, width - 34]) {
      px('#294841', x, height - 5, 8, 4);
      px('#6ef1c3', x + 2, height - 3, 4, 2);
    }

    text('#89eab0', 7, `CH ${String(chapter).padStart(2, '0')}`, 16, 15, true);
    text('#fff1aa', 11, brief.title, 46, 12, true);
    let y = 27;
    for (const line of description) { text('#e1f3e8', 9, line, 15, y); y += 10; }
    for (const line of objective) { text('#99f4b4', 9, line, 15, y); y += 10; }
    px('#f1c866', 15, y + 1, 9, 9);
    text('#142229', 7, 'E', 17, y + 1, true);
    text('#fff1aa', 8, '联系长官', 27, y + 1, true);
    text('#aacdc0', 7, '接取后暂停计时·不计分', 65, y + 2);
    briefSprites.set(chapter, sprite);
    return sprite;
  }

  MG.StoryComms = {
    briefs: campaignBriefs,
    mount(parent) {
      if (this.panel) return;
      parent.insertAdjacentHTML('beforeend', `
        <section id="comm-panel" class="px-box hidden" aria-labelledby="comm-speaker">
          <div class="comm-top">
            <span id="comm-speaker"></span>
            <div class="voice-bar" aria-label="选择并试听说话音色">
              <span id="comm-voice-lbl"></span>
              ${MG.Audio.voices.map((voice, i) => `<button class="v-chip" data-v="${i}" type="button" aria-label="${voice.label}" title="${voice.label}">${i + 1}</button>`).join('')}
            </div>
          </div>
          <div class="comm-main">
            <div class="comm-avatar-wrap"><canvas id="comm-avatar" width="96" height="96" aria-hidden="true"></canvas></div>
            <div class="comm-body">
              <div id="comm-text"></div>
              <button id="comm-next" class="comm-next hidden" type="button"></button>
              <div id="comm-choices" class="comm-choices hidden">
                <button id="btn-comm-yes" class="px-btn yes" type="button">接受任务 [E]</button>
                <button id="btn-comm-no" class="px-btn no" type="button">稍后再说 [Esc]</button>
              </div>
            </div>
          </div>
        </section>`);
      const el = (id) => document.getElementById(id);
      this.panel = el('comm-panel');
      this.portrait = el('comm-avatar');
      this.speaker = el('comm-speaker');
      this.text = el('comm-text');
      this.next = el('comm-next');
      this.choices = el('comm-choices');
      this.voice = el('comm-voice-lbl');
      this.buttons = Array.from(this.panel.querySelectorAll('.v-chip'));
      MG.Audio.initVoice();
      this.syncVoice();
      for (const [i, button] of this.buttons.entries()) button.addEventListener('click', () => {
        MG.Audio.previewVoice(i);
        this.syncVoice();
      });
      this.next.onclick = () => MG.Campaign.advanceDialogue();
      el('btn-comm-yes').onclick = () => MG.Campaign.acceptMission();
      el('btn-comm-no').onclick = () => MG.Campaign.deferMission();
    },
    syncVoice() {
      const i = MG.Audio.voiceIndex;
      this.voice.textContent = MG.Audio.voices[i].label.replace(/^\d+\. /, '');
      for (const [index, button] of this.buttons.entries()) {
        button.classList.toggle('active', index === i);
        button.setAttribute('aria-pressed', String(index === i));
      }
    },
    drawBrief(ctx, chapter, monster, now) {
      const sprite = getBriefSprite(chapter);
      if (!sprite || !monster) return;
      const cam = MG.Cam;
      const altitude = monster.hgt + 3;
      const bob = Math.sin(now * 0.004) * 3;
      const normalScale = Math.min(1, cam.W * 0.56 / sprite.width, cam.H * 0.31 / sprite.height);
      const aboveHead = cam.H * 0.5 - (altitude + monster.z) * MG.CONFIG.spacing;
      const beside = aboveHead < sprite.height * normalScale + 16;
      const sideSpace = Math.max(36, cam.W * 0.5 - monster.rad - 22);
      const scale = beside ? Math.min(normalScale, sideSpace / sprite.width) : normalScale;
      const w = Math.round(sprite.width * scale), h = Math.round(sprite.height * scale);
      const side = cam.rightVec();
      const offset = beside ? monster.rad + 8 + w * 0.5 : 0;
      const heightAboveGround = beside ? monster.hgt * 0.62 : altitude;
      const pin = cam.project(monster.x + side.x * offset, monster.y + side.y * offset,
        monster.z + heightAboveGround + bob, {});
      const x = Math.round(pin.sx - w * 0.5), y = Math.round(pin.sy - h * (beside ? 0.55 : 1));
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sprite, x, y, w, h);
      const pulse = Math.floor(now / 95) % 4;
      ctx.fillStyle = pulse < 2 ? '#b1ffbf' : '#46b597';
      for (const vent of [30, sprite.width - 30]) {
        const sx = Math.round(x + vent * scale);
        ctx.fillRect(sx, y + h + 1, 1, 2 + pulse);
        ctx.fillRect(sx + 2, y + h + 5 + pulse, 1, 1);
      }
      ctx.restore();
    },
    hide() {
      if (this.panel) this.panel.classList.add('hidden');
    },
    draw(line, time, action, radio) {
      if (!this.panel) return;
      this.panel.classList.remove('hidden');
      this.speaker.textContent = (radio ? '联军电台 / ' : '现场通话 / ') + names[line.speaker];
      this.text.textContent = line.characters.slice(0, line.shown).join('');
      this.choices.classList.toggle('hidden', action !== 'choice');
      this.next.classList.toggle('hidden', action !== 'next' && action !== 'close');
      this.next.textContent = action === 'close' ? '返回城市 [E]' : '继续 [E / 空格]';
      paintPortrait(this.portrait, line.speaker, time, line.shown < line.characters.length);
    }
  };
})(window.MG);

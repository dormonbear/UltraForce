<script setup>
import { computed, ref, onMounted, watch } from 'vue'
const zh = ref(false)
onMounted(() => {
  zh.value = navigator.language.toLowerCase().startsWith('zh')
})
const tr = (en, cn) => (zh.value ? cn : en)
const q = ref(':g user')
const active = ref(0)
const preview = ref(false)
const favorite = ref([])
const input = ref()
const rows = [
  ['Users', 'Setup', 'User Management', 'g', '用户管理'],
  ['Permission Sets', 'Setup', 'User Management', 'g', '用户管理'],
  ['Roles', 'Setup', 'User Management', 'g', '用户管理'],
  ['Debug Logs', 'Setup', 'Monitoring', 'g', '监控'],
  ['Account.Name', 'Field', 'Account · Text', 'o', '客户 · 文本'],
  ['Account.OwnerId', 'Field', 'Account · User', 'o', '客户 · 用户'],
  ['Account', 'Object', 'Standard object', 'o', '标准对象'],
  ['AccountHelper', 'Apex', 'Class', 'c', '类'],
  ['WeatherHistoryService', 'Apex', 'Class', 'c', '类'],
  ['Opportunity Approval', 'Flow', 'Opportunity', 'f', '商机']
]
const results = computed(() => {
  const [_, scope, query] = q.value
    .trim()
    .toLowerCase()
    .match(/^(?::([a-z])\s*)?(.*)$/)
  return rows
    .filter(
      (r) =>
        (!scope || scope === r[3]) &&
        [r[0], r[2], r[4], r[0].replace(/[^A-Z]/g, '')].some((v) => v.toLowerCase().includes(query))
    )
    .sort((a, b) => Number(favorite.value.includes(b[0])) - Number(favorite.value.includes(a[0])))
})
watch(
  q,
  () => {
    active.value = 0
    preview.value = false
  },
  { flush: 'sync' }
)
function example(value) {
  q.value = value
  input.value.focus()
}
function pin(name) {
  const a = favorite.value
  favorite.value = a.includes(name) ? a.filter((v) => v !== name) : [name, ...a]
  active.value = results.value.findIndex((r) => r[0] === name)
  input.value.focus()
}
function key(e) {
  if (e.isComposing) return
  const n = results.value.length
  if (e.key === 'Escape') {
    if (preview.value) preview.value = false
    else q.value = ''
    return
  }
  if (!n) return
  if (e.key === 'Enter') preview.value = !preview.value
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    active.value = (active.value + n + (e.key === 'ArrowDown' ? 1 : -1)) % n
    document.getElementById('sample-' + active.value)?.scrollIntoView({ block: 'nearest' })
  }
}
</script>
<template>
  <div class="uf-site" :lang="zh ? 'zh-CN' : 'en'">
    <header class="hero">
      <div class="pitch">
        <button class="language" @click="zh = !zh">{{ zh ? 'English' : '简体中文' }}</button>
        <h1>{{ tr('Search', '快速搜索') }}<br /><em>Salesforce.</em></h1>
        <p>
          {{
            tr(
              'Find fields, Apex classes and Setup pages with one keyboard shortcut.',
              '用一个快捷键，查找字段、Apex 类和设置页面。'
            )
          }}
        </p>
        <a
          class="install"
          href="https://chromewebstore.google.com/detail/ultraforce-for-salesforce/maemkmihjmlfilhpfeeindecjnagelkh"
          >{{ tr('Add to Chrome', '添加到 Chrome') }} ↗</a
        >
        <a class="guide" href="/guide/quick-start">{{ tr('Quick start', '快速上手') }}</a>
      </div>
      <div class="play">
        <div class="topline">
          {{ tr('Try the search box', '试试搜索框') }} <span>{{ tr('Sample data only', '仅使用示例数据') }}</span>
        </div>
        <div class="box">
          <label
            ><svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              aria-hidden="true"
            >
              <circle cx="10" cy="10" r="7" />
              <path d="M15 15l7 7" />
            </svg>
            <input
              ref="input"
              v-model="q"
              role="combobox"
              aria-controls="samples"
              :aria-activedescendant="results.length ? 'sample-' + active : undefined"
              aria-expanded="true"
              :aria-label="tr('Search sample metadata', '搜索示例元数据')"
              :placeholder="tr('Search metadata', '搜索元数据')"
              @keydown="key"
            />
            <button v-if="q" :aria-label="tr('Clear', '清空')" @click="example('')">×</button></label
          >
          <div class="hits" role="listbox" id="samples" :aria-label="tr('Results', '结果')">
            <div
              v-for="(r, i) in results"
              :key="r[0]"
              :id="'sample-' + i"
              role="option"
              :aria-selected="i === active"
              @click="
                active = i;
                preview = true;
                input.focus()
              "
            >
              <b>{{ r[0] }}</b><small>{{ tr(r[2], r[4]) }}</small><span v-if="favorite.includes(r[0])">★</span>
            </div>
            <p v-if="!results.length">
              {{ tr('No sample matches. Try Account.', '没有匹配的示例，请试试 Account。') }}
            </p>
          </div>
          <div class="tools" v-if="results[active]">
            <button @click="preview = !preview">{{ preview ? tr('Back', '返回') : tr('Preview', '预览') }} ↵</button>
            <button @click="pin(results[active][0])">
              {{ favorite.includes(results[active][0]) ? tr('Unpin', '取消收藏') : tr('Pin favorite', '收藏') }}
            </button>
          </div>
          <div class="detail" v-if="preview && results[active]" aria-live="polite">
            {{ results[active][1] }} · {{ results[active][0] }} · {{ tr(results[active][2], results[active][4]) }}
          </div>
        </div>
        <div class="examples">
          <button v-for="v of [':g user', 'Account.', ':c WHS', ':f approval']" :key="v" @click="example(v)">
            {{ v }}
          </button>
        </div>
      </div>
    </header>
    <section id="demo">
      <div>
        <h2>{{ tr('From search to favorite.', '从搜索到收藏。') }}</h2>
        <p>
          {{
            tr(
              'Press Cmd+B on Mac or Ctrl+B on Windows. Type :g user, select Permission Sets and press Space to preview. Open Actions with Cmd+K or Ctrl+K to pin it.',
              'Mac 按 Cmd+B，Windows 按 Ctrl+B。输入 :g user，选中权限集，按空格预览，再按 Cmd+K 或 Ctrl+K 打开操作菜单并收藏。'
            )
          }}
        </p>
        <a href="/features/metadata-search">{{ tr('Salesforce metadata search', 'Salesforce 元数据搜索') }} →</a>
        <a href="/features/setup-navigation">{{ tr('Salesforce Setup navigation', 'Salesforce 设置导航') }} →</a>
        <a href="/guide/settings#local-data">{{ tr('Privacy and local storage', '隐私与本地存储') }} →</a>
        <a href="/roadmap">{{ tr('Roadmap and voting', '路线图与投票') }} →</a>
      </div>
      <video
        controls
        playsinline
        preload="none"
        poster="/media/ultraforce-poster.png"
        width="1280"
        height="720"
        :aria-label="tr('UltraForce demo', 'UltraForce 演示')"
        src="/media/UltraForce.mp4"
      ></video>
    </section>
  </div>
</template>
<style scoped>
.uf-site {
  --uf: #284af8;
  color: #101421;
  background: #f5f5ec;
  line-height: 1.55;
}
.hero,
section {
  display: grid;
  grid-template-columns: 0.96fr 1.04fr;
  gap: 6%;
  align-items: center;
  padding: clamp(48px, 7vw, 120px) max(6%, calc((100vw - 1200px) / 2));
}
.hero {
  background: repeating-radial-gradient(
    ellipse 44% 101% at 95% 86%,
    transparent 0 36px,
    #a9bbff 37px,
    transparent 38px 55px
  );
  position: relative;
  isolation: isolate;
}
.hero:before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(100deg, #f5f5ec 44%, transparent 86%);
  z-index: -1;
}
h1,
h2 {
  font-size: clamp(55px, 7.2vw, 100px);
  font-weight: 750;
  line-height: 1.02;
  letter-spacing: -0.068em;
}
em {
  font-style: normal;
  color: var(--uf);
}
.pitch p,
section p {
  font-size: clamp(17px, 1.5vw, 21px);
  max-width: 420px;
  margin: 25px 0 36px;
}
.install,
.guide {
  font-weight: 650;
  display: inline-block;
  padding: 15px 20px;
  border-radius: 32px;
}
.install {
  background: var(--uf);
  color: white;
}
.install:hover {
  background: #162caa;
}
.guide:hover,
section a:hover,
.language:hover {
  text-decoration: underline;
}
.language {
  font-size: 14px;
  margin-bottom: 26px;
  color: #233ca8;
}
.play {
  min-width: 0;
}
.topline,
.tools,
.examples,
label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.topline {
  margin-bottom: 14px;
  font-weight: 650;
}
.topline span {
  font-size: 13px;
  color: #404862;
  background: #f5f5ec;
}
.box {
  overflow: hidden;
  border-radius: 22px;
  background: white;
  box-shadow:
    0 24px 70px -16px #121b643d,
    0 2px 7px #24285424;
}
label {
  padding: 16px 20px;
  border-bottom: 1px solid #d9deeb;
  font-size: 22px;
}
input {
  width: 100%;
  min-width: 0;
  color: inherit;
  background: white;
}
.hits {
  padding: 8px;
  height: 204px;
  overflow: auto;
}
.hits [role='option'] {
  display: grid;
  grid-template-columns: 1fr auto;
  padding: 10px 14px;
  cursor: pointer;
  line-height: 22px;
  border-radius: 12px;
}
.hits [aria-selected='true'] {
  background: #e3eaff;
  box-shadow: inset 3px 0 var(--uf);
}
.hits small {
  grid-column: 1;
  color: #51596c;
}
.hits span {
  grid-area: 1/2/3/3;
  align-self: center;
  color: #886102;
}
.hits p,
.detail {
  padding: 16px;
}
.tools {
  border-top: 1px solid #d9deeb;
  padding: 14px 22px;
  color: var(--uf);
  font-weight: 600;
}
.examples {
  justify-content: flex-start;
  flex-wrap: wrap;
  margin-top: 24px;
  gap: 8px;
}
.examples button {
  font: 14px monospace;
  padding: 6px 10px;
  border: 1px solid #bfc6de;
  background: white;
  border-radius: 8px;
  box-shadow: 0 3px #c0c5df;
}
button:focus-visible,
input:focus-visible,
a:focus-visible {
  outline: 3px solid #6482ff;
  outline-offset: 2px;
}
section {
  background: #101421;
  color: white;
  grid-template-columns: 0.8fr 1.2fr;
  scroll-margin-top: 64px;
}
section a {
  display: block;
  color: #caff65;
  margin: 12px 0;
}
h2 {
  font-size: clamp(36px, 4.4vw, 68px);
}
video {
  width: 100%;
  height: auto;
  border-radius: 18px;
}
@media (max-width: 850px) {
  .hero,
  section {
    grid-template-columns: 100%;
    gap: 46px;
  }
  h1 {
    font-size: clamp(48px, 12vw, 82px);
  }
  .hero:before {
    background: linear-gradient(#f5f5ec 40%, transparent);
  }
  .guide {
    padding-inline: 10px;
  }
}
</style>

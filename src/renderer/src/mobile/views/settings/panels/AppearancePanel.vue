<script setup lang="ts">
import { computed } from 'vue'
import { useSettingsStore } from '../../../../stores/settingsStore'
import { UI_STYLE_META, type UiStyle } from '../../../../ui/useUiSkin'
import AppIcon from '../../../../ui/AppIcon.vue'

/**
 * 外观设置（1.6.0）
 * - 两套界面风格即时切换：经典 / 黑胶首页
 * - 黑胶的唱片标签与高亮跟随主题色，不再单独选色
 * - 性能模式、电视模式与皮肤一起构成「显示与交互」总控
 */
const settingsStore = useSettingsStore()
const a = computed(() => settingsStore.appearance)

const themeModes = [
  { label: '跟随系统', value: 'system' },
  { label: '浅色', value: 'light' },
  { label: '深色', value: 'dark' }
] as const

const themeColors = [
  '#2C8EFD', '#0a84ff', '#5e5ce6', '#bf5af2',
  '#ff375f', '#ff9f0a', '#30d158', '#18a058',
  '#00c7be', '#8e8e93'
]

const skinOrder: UiStyle[] = ['classic', 'demo']

const perfModes = [
  { label: '自动', value: 'auto', desc: '按设备性能自动选择' },
  { label: '流畅优先', value: 'high', desc: '全量动效与模糊' },
  { label: '省电轻量', value: 'lite', desc: '减少动效，弱机更顺' }
] as const

const tvModes = [
  { label: '自动识别', value: 'auto', desc: '电视 / 盒子自动开启' },
  { label: '强制开启', value: 'on', desc: '手机接遥控器调试' },
  { label: '关闭', value: 'off', desc: '不启用遥控器导航' }
] as const

function setSkin(style: UiStyle): void {
  a.value.uiStyle = style
}

</script>

<template>
  <div class="sp-panel appearance-panel">
    <div class="mp-section-title">界面风格</div>
    <p class="ap-lead">两套界面可随时切换，设置与播放状态都会保留。</p>

    <div class="skin-list">
      <button
        v-for="style in skinOrder"
        :key="style"
        type="button"
        class="skin-card"
        :class="[`skin-${style}`, { active: a.uiStyle === style }]"
        @click="setSkin(style)"
      >
        <span class="skin-preview" aria-hidden="true">
          <!-- 经典：分组卡片 + 胶囊底栏 -->
          <span v-if="style === 'classic'" class="pv pv-classic">
            <span class="pv-title"></span>
            <span class="pv-card"></span>
            <span class="pv-card short"></span>
            <span class="pv-dock"><i></i><i></i><i class="big"></i><i></i><i></i></span>
          </span>
          <!-- 黑胶：唱片仪表盘 + 每日推荐 + 热搜 -->
          <span v-else-if="style === 'demo'" class="pv pv-demo">
            <span class="pv-demo-top">
              <span class="pv-vinyl"><i></i></span>
              <span class="pv-date">09.21</span>
            </span>
            <span class="pv-hot"></span>
            <span class="pv-grid"><i></i><i></i><i></i><i></i></span>
            <span class="pv-bar"></span>
          </span>
        </span>

        <span class="skin-meta">
          <span class="skin-name">{{ UI_STYLE_META[style].label }}</span>
        </span>
      </button>
    </div>

    <div class="mp-section-title">主题模式</div>
    <div class="mp-segment">
      <span
        v-for="m in themeModes"
        :key="m.value"
        class="seg-item"
        :class="{ active: a.themeMode === m.value }"
        @click="a.themeMode = m.value"
      >
        {{ m.label }}
      </span>
    </div>

    <div class="mp-section-title">主题色</div>
      <div class="mp-list color-list">
        <span
          v-for="c in themeColors"
          :key="c"
          class="color-dot"
          :class="{ active: a.customThemeColor === c }"
          :style="{ background: c }"
          @click="a.customThemeColor = c"
        >
          <i v-if="a.customThemeColor === c" class="mgc_check_line"></i>
        </span>
        <label
          class="color-dot custom"
          :style="{ background: 'conic-gradient(#ff375f, #ff9f0a, #30d158, #0a84ff, #bf5af2, #ff375f)' }"
        >
          <input
            type="color"
            :value="a.customThemeColor"
            class="color-input"
            @input="a.customThemeColor = ($event.target as HTMLInputElement).value"
          />
        </label>
    </div>

    <div class="mp-section-title">性能模式</div>
    <div class="option-cards">
      <button
        v-for="item in perfModes"
        :key="item.value"
        type="button"
        class="option-card"
        :class="{ active: a.performanceMode === item.value }"
        @click="a.performanceMode = item.value"
      >
        <span class="option-head">
          <strong>{{ item.label }}</strong>
          <AppIcon v-if="a.performanceMode === item.value" name="check" :size="15" />
        </span>
        <span class="option-desc">{{ item.desc }}</span>
      </button>
    </div>

    <div class="mp-section-title">电视模式</div>
    <div class="option-cards">
      <button
        v-for="item in tvModes"
        :key="item.value"
        type="button"
        class="option-card"
        :class="{ active: a.tvMode === item.value }"
        @click="a.tvMode = item.value"
      >
        <span class="option-head">
          <strong>{{ item.label }}</strong>
          <AppIcon v-if="a.tvMode === item.value" name="check" :size="15" />
        </span>
        <span class="option-desc">{{ item.desc }}</span>
      </button>
    </div>

    <div class="tip">
      电视模式会放大字号、强化焦点框，并把方向键 / OK / 返回 / 菜单 / 频道键映射到页面导航。
    </div>
  </div>
</template>

<style scoped>
.appearance-panel {
  padding-bottom: 18px;
}

.ap-lead {
  margin: -4px 20px 12px;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--mp-text-3);
}

.skin-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 0 20px;
}

.skin-card {
  position: relative;
  display: flex;
  align-items: stretch;
  gap: 14px;
  padding: 12px;
  border: 1.5px solid transparent;
  border-radius: var(--mp-r-lg);
  background: var(--mp-bg-elevated);
  box-shadow: var(--mp-shadow-sm);
  color: var(--mp-text);
  text-align: left;
  transition:
    border-color 0.18s ease,
    transform 0.18s cubic-bezier(0.32, 0.72, 0.35, 1),
    box-shadow 0.18s ease;
}

.skin-card:active {
  transform: scale(0.985);
}

.skin-card.active {
  border-color: var(--mp-primary);
  box-shadow:
    0 0 0 3px color-mix(in srgb, var(--mp-primary) 12%, transparent),
    var(--mp-shadow-sm);
}

.skin-preview {
  position: relative;
  width: 104px;
  height: 92px;
  flex-shrink: 0;
  border-radius: 16px;
  overflow: hidden;
  background: #f5f5f7;
  border: 0.5px solid rgba(0, 0, 0, 0.06);
}

.skin-meta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 5px;
  padding-right: 8px;
}

.skin-name {
  display: flex;
  align-items: baseline;
  gap: 7px;
  font-size: 15.5px;
  font-weight: 700;
}

/* ---------- 迷你预览：经典 ---------- */
.pv {
  position: absolute;
  inset: 0;
  display: block;
}

.pv-classic {
  padding: 10px 8px;
  background: #f5f5f7;
}

.pv-classic .pv-title {
  display: block;
  width: 34px;
  height: 7px;
  border-radius: 4px;
  background: #1c1c1e;
  margin: 2px 0 8px 2px;
}

.pv-classic .pv-card {
  display: block;
  height: 18px;
  border-radius: 6px;
  background: #fff;
  margin-bottom: 5px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
}

.pv-classic .pv-card.short {
  height: 14px;
  width: 70%;
}

.pv-classic .pv-dock {
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 8px;
  height: 18px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.9);
  display: flex;
  align-items: center;
  justify-content: space-around;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
}

.pv-classic .pv-dock i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #c4c7cf;
}

.pv-classic .pv-dock i.big {
  width: 14px;
  height: 14px;
  background: linear-gradient(135deg, #2c8efd, #74b9ff);
}

/* ---------- 迷你预览：黑胶 ---------- */
.pv-demo {
  padding: 8px;
  background: #07080a;
}

.pv-demo-top {
  display: flex;
  align-items: center;
  gap: 7px;
}

.pv-vinyl {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: repeating-radial-gradient(circle, #1b1d21 0 2px, #101115 2px 4px);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.6);
}

.pv-vinyl i {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--mp-primary);
}

.pv-date {
  font-size: 12px;
  font-weight: 800;
  color: #f5f5f6;
  letter-spacing: -0.5px;
}

.pv-hot {
  display: block;
  height: 16px;
  margin: 7px 0 6px;
  border-radius: 5px;
  background: #15171b;
}

.pv-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
}

.pv-grid i {
  height: 13px;
  border-radius: 4px;
  background: #15171b;
}

.pv-bar {
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 7px;
  height: 12px;
  border-radius: 6px;
  background: #1a1c21;
  border-left: 3px solid var(--mp-primary);
}

/* ---------- 选项卡 ---------- */
.option-cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding: 0 20px;
}

.option-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px;
  border: 1.5px solid transparent;
  border-radius: 16px;
  background: var(--mp-bg-elevated);
  box-shadow: var(--mp-shadow-sm);
  color: var(--mp-text);
  text-align: left;
  transition: border-color 0.16s ease, transform 0.16s ease;
}

.option-card:active {
  transform: scale(0.97);
}

.option-card.active {
  border-color: var(--mp-primary);
  background: color-mix(in srgb, var(--mp-primary) 7%, var(--mp-bg-elevated));
}

.option-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}

.option-head strong {
  font-size: 12.5px;
  font-weight: 650;
}

.option-head :deep(.app-icon) {
  color: var(--mp-primary);
}

.option-desc {
  font-size: 10.5px;
  line-height: 1.4;
  color: var(--mp-text-3);
}

@media (orientation: landscape) and (min-width: 640px) {
  .appearance-panel {
    width: 100%;
    max-width: 760px;
    margin: 0 auto;
  }

  .skin-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

  .skin-card {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }

  .skin-preview {
    width: 100%;
    height: 142px;
  }

  .skin-meta {
    padding: 0 4px 2px;
    align-items: center;
    justify-content: flex-start;
  }

  .skin-name {
    font-size: 16px;
  }
}

@media (max-width: 340px) {
  .option-cards {
    grid-template-columns: 1fr;
  }

  .skin-preview {
    width: 88px;
    height: 86px;
  }
}
</style>

/**
 * Component render tests.
 *
 * There were none at all before, and that is the direct cause of most of the
 * findings this suite now guards: a Sleep button the device answers 400 to, a
 * Wi-Fi tile whose value was a permanent em dash, two confirm dialogs describing
 * things the unit never does, and a settings panel that reported "Saved" and then
 * reverted. Each test below asserts on the rendered DOM, not on a helper.
 *
 * `@nextcloud/vue` is stubbed: it is a large ESM bundle with its own SCSS, and
 * these tests are about OUR markup. The stubs keep the props/slots contract
 * (label text, disabled state, data-attributes) that the assertions read.
 */
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Vue from 'vue'
import { PiniaVuePlugin } from 'pinia'

vi.mock('@nextcloud/vue', () => {
	const passthrough = (tag) => {
		const el = tag === 'NcButton' ? 'button' : 'div'
		return {
			name: tag,
			inheritAttrs: false,
			props: { type: { default: '' }, disabled: { type: Boolean, default: false }, name: { default: '' }, open: { type: Boolean, default: false }, heading: { default: '' } },
			template: `<${el} v-bind="$attrs" :disabled="disabled || null" :data-nc="'${tag}'" :data-name="name" :data-heading="heading" @click="$emit('click', $event)"><span class="stub-heading">{{ heading }}</span><slot /><slot name="actions" /></${el}>`,
		}
	}
	return {
		NcButton: passthrough('NcButton'),
		NcNoteCard: passthrough('NcNoteCard'),
		NcDialog: passthrough('NcDialog'),
		NcIconSvgWrapper: { name: 'NcIconSvgWrapper', props: { path: { default: '' }, size: { default: 16 } }, template: '<span class="icon" :data-path="path" />' },
		NcCheckboxRadioSwitch: {
			name: 'NcCheckboxRadioSwitch',
			inheritAttrs: false,
			props: { checked: { type: Boolean, default: false }, disabled: { type: Boolean, default: false }, modelValue: { default: '' }, value: { default: '' }, type: { default: 'checkbox' }, name: { default: '' } },
			template: '<label v-bind="$attrs" :data-checked="String(checked)" :data-disabled="String(disabled)"><slot /></label>',
		},
	}
})

vi.mock('@/services/api.js', () => ({
	DEFAULT_DEVICE_ID: 1,
	getState: vi.fn(async () => ({})),
	streamUrl: vi.fn((id) => `/apps/nc_litter/api/devices/${id}/stream`),
	postAction: vi.fn(async () => ({ ok: true })),
	getCycles: vi.fn(async () => []),
	getCycle: vi.fn(async () => ({})),
	getSettings: vi.fn(async () => ({})),
	setSettings: vi.fn(async () => ({ ok: true, settings: {}, errors: {} })),
	connectTest: vi.fn(async () => ({ ok: true })),
	exportCyclesUrl: vi.fn(() => '/export'),
	getAlfredAlerts: vi.fn(async () => []),
}))

import * as api from '@/services/api.js'
import AppShell from '@/components/AppShell.vue'
import ControlPad from '@/components/ControlPad.vue'
import LifetimeStats from '@/components/LifetimeStats.vue'
import StatusHero from '@/components/StatusHero.vue'
import MaintenanceHints from '@/components/MaintenanceHints.vue'
import StatusStrip from '@/components/StatusStrip.vue'
import SettingsView from '@/views/SettingsView.vue'
import { useDeviceStore } from '@/store/device.js'

import { cycleRows, settingsBlock, stateDto } from './fixtures.js'

Vue.use(PiniaVuePlugin)

/** @returns {import('@vue/test-utils').Wrapper} */
const mountWith = (component, options = {}) => mount(component, { pinia: createPinia(), ...options })

describe('ControlPad', () => {
	const LIVE_CAPS = stateDto().capabilities

	/** @returns {string[]} the `data-action` of every rendered button */
	const actionsOf = (wrapper) => wrapper.findAll('[data-action]').wrappers.map((w) => w.attributes('data-action'))

	it('offers NO Sleep or Wake button — the LR4 has no sleep write path', () => {
		const wrapper = mountWith(ControlPad, { propsData: { capabilities: LIVE_CAPS } })
		const actions = actionsOf(wrapper)

		expect(actions).not.toContain('sleep_on')
		expect(actions).not.toContain('sleep_off')
		expect(wrapper.text()).not.toMatch(/sleep/i)
		expect(wrapper.text()).not.toMatch(/\bwake\b/i)
	})

	it('offers exactly one honest reset control, not "Empty globe" + "Reset drawer"', () => {
		const wrapper = mountWith(ControlPad, { propsData: { capabilities: LIVE_CAPS } })
		const actions = actionsOf(wrapper)

		expect(actions.filter((a) => ['reset', 'empty', 'reset_drawer'].includes(a))).toEqual(['reset'])
		expect(wrapper.text()).toContain('Reset / clear error')
		expect(wrapper.text()).not.toContain('Empty globe')
		expect(wrapper.text()).not.toContain('Reset drawer')
	})

	it('describes what the reset actually does', async () => {
		const wrapper = mountWith(ControlPad, { propsData: { capabilities: LIVE_CAPS } })
		await wrapper.find('[data-action="reset"]').trigger('click')

		const body = wrapper.find('[data-testid="empty-confirm"]').text()
		// The old copy promised the globe would tip everything into the drawer and
		// that a counter would be cleared. It does neither.
		expect(body).not.toMatch(/tips everything into the waste drawer/i)
		expect(body).not.toMatch(/clears the cycles-since-empty count/i)
		expect(body).toMatch(/clears whatever fault/i)
		expect(body).toMatch(/globe may turn once/i)
		expect(body).toMatch(/manual job/i)
	})

	it('gates every button on the capability block', () => {
		const wrapper = mountWith(ControlPad, {
			propsData: { capabilities: { clean: true, reset: false, night_light: false, panel_lock: false, wait_time: false } },
		})
		expect(actionsOf(wrapper)).toEqual(['clean'])
		expect(wrapper.find('[data-testid="wait-time"]').exists()).toBe(false)
	})

	it('renders the full pad for the live capability block', () => {
		const wrapper = mountWith(ControlPad, { propsData: { capabilities: LIVE_CAPS } })
		expect(actionsOf(wrapper).sort()).toEqual(
			['clean', 'night_light_on', 'panel_lock_on', 'reset', 'set_wait_time'].sort(),
		)
	})

	it('offers only the wait-time values the unit accepts', () => {
		const wrapper = mountWith(ControlPad, {
			propsData: { capabilities: LIVE_CAPS, waitTimeValues: LIVE_CAPS.wait_time_values, waitTime: 7 },
		})
		const values = wrapper.findAll('option').wrappers
			.map((w) => w.attributes('value'))
			.filter((v) => v !== '')
		expect(values).toEqual(['3', '7', '15', '25', '30'])
	})

	it('blames the unreachable unit, not a group membership that cannot be false', () => {
		const wrapper = mountWith(ControlPad, {
			propsData: { capabilities: LIVE_CAPS, disabled: true, deviceLabel: 'Poop Roller' },
		})
		expect(wrapper.text()).toContain('Poop Roller is not reporting')
		expect(wrapper.text()).not.toMatch(/operator group/i)
	})
})

describe('StatusHero', () => {
	it('renders NO Wi-Fi tile and no signal bars', () => {
		const wrapper = mountWith(StatusHero, { propsData: { state: stateDto() } })

		expect(wrapper.find('[data-field="rssi"]').exists()).toBe(false)
		expect(wrapper.find('.nc-litter-bars').exists()).toBe(false)
		expect(wrapper.text()).not.toMatch(/Wi-?Fi/i)
		expect(wrapper.text()).not.toMatch(/dBm/)
	})

	it('spends the freed tile on a reading the unit actually reports', () => {
		const wrapper = mountWith(StatusHero, { propsData: { state: stateDto() } })
		const tile = wrapper.find('[data-field="wait-time"]')
		expect(tile.exists()).toBe(true)
		expect(tile.text()).toContain('Wait time')
		expect(tile.text()).toContain('7 min')
	})

	it('renders every label the tiles promise', () => {
		const wrapper = mountWith(StatusHero, { propsData: { state: stateDto() } })
		// "Litter" rendered as literally nothing when the label was clipped; the text
		// must at least be in the DOM for the CSS fix to have anything to show.
		expect(wrapper.find('[data-field="litter-gauge"]').text()).toContain('Litter')
		expect(wrapper.find('[data-field="drawer-gauge"]').text()).toContain('Waste drawer')
		expect(wrapper.find('[data-field="drawer-gauge"]').text()).toContain('7% full')
		expect(wrapper.find('[data-field="litter-gauge"]').text()).toContain('90% left')
	})

	it('separates the configured sleep window from resting right now', () => {
		const off = mountWith(StatusHero, { propsData: { state: stateDto() } })
		expect(off.find('[data-field="sleep-window"]').text()).toContain('Off')
		expect(off.find('[data-field="sleep-window"]').text()).not.toMatch(/resting/i)

		const resting = mountWith(StatusHero, {
			propsData: {
				state: stateDto({
					sleeping: true,
					sleep_schedule: { enabled: true, start_time: '22:00', end_time: '06:00', writable: false },
				}),
			},
		})
		expect(resting.find('[data-field="sleep-window"]').text()).toContain('22:00')
		expect(resting.find('[data-field="sleep-window"]').text()).toContain('resting now')
	})
})

describe('StatusStrip', () => {
	it('leads with the unit name; the colour tile moved up into the banner', () => {
		const wrapper = mountWith(StatusStrip, { propsData: { state: stateDto({ name: 'Poop Roller' }), connected: true } })
		expect(wrapper.find('[data-field="banner-tile"]').exists()).toBe(false)
		expect(wrapper.find('img').exists()).toBe(false)
		const first = wrapper.element.firstElementChild
		expect(first.classList.contains('nc-litter-chip--name')).toBe(true)
		expect(first.textContent).toBe('Poop Roller')
	})

	it('renders no permanent "Wi-Fi —" chip', () => {
		const wrapper = mountWith(StatusStrip, { propsData: { state: stateDto(), connected: true } })
		expect(wrapper.find('[data-field="rssi"]').exists()).toBe(false)
		expect(wrapper.text()).not.toMatch(/Wi-?Fi/i)
	})

	it('reports the freshness of the reading, not the unreliable last_seen', () => {
		const wrapper = mountWith(StatusStrip, {
			// `last_seen` in the fixture is three days old on a healthy unit.
			propsData: { state: stateDto(), ageS: 4, connected: true },
		})
		const chip = wrapper.find('[data-field="last-seen"]')
		expect(chip.text()).toContain('just now')
		expect(chip.text()).not.toMatch(/2026-07-27/)
	})
})

describe('LifetimeStats', () => {
	it('does not contradict the History badges about faults', () => {
		const wrapper = mountWith(LifetimeStats, {
			propsData: { state: stateDto(), cycles: cycleRows(), deviceName: 'Poop Roller' },
		})
		// 1 of the 8 real rows completed; the other 7 are badged INTERRUPTED in the
		// History list. This panel used to draw a 100% donut over the same rows.
		expect(wrapper.text()).toContain('1 of 8')
		expect(wrapper.text()).toContain('never seen to finish')
		expect(wrapper.text()).not.toContain('8 of 8')
		expect(wrapper.find('.nc-litter-donut__label').text()).toBe('13%')
	})

	it('renders no Wi-Fi identity row and truncates the whisker id', () => {
		const wrapper = mountWith(LifetimeStats, { propsData: { state: stateDto(), cycles: cycleRows() } })
		expect(wrapper.text()).not.toMatch(/Wi-?Fi/i)
		const full = stateDto().whisker_device_id
		expect(wrapper.text()).not.toContain(full)
		expect(wrapper.text()).toContain(full.slice(0, 8))
	})

	it('claims a drawer-empties count only when levels were recorded', () => {
		const withLevels = mountWith(LifetimeStats, { propsData: { state: stateDto(), cycles: cycleRows() } })
		expect(withLevels.text()).toContain('Drawer empties')

		const blind = cycleRows().map((c) => ({ ...c, drawer_before: null, drawer_after: null }))
		const without = mountWith(LifetimeStats, { propsData: { state: stateDto(), cycles: blind } })
		expect(without.text()).not.toContain('Drawer empties')
	})
})

describe('AppShell NC family banner', () => {
	it('shows the 36 px colour tile and the app name "NC Litter"', () => {
		const wrapper = mountWith(AppShell, { propsData: { state: stateDto(), connected: true } })
		const banner = wrapper.find('[data-testid="app-banner"]')
		expect(banner.exists()).toBe(true)
		expect(banner.element.tagName).toBe('HEADER')

		const tile = banner.find('img[data-field="banner-tile"]')
		expect(tile.exists()).toBe(true)
		// imagePath() only knows the app's web root inside Nextcloud; here it is
		// just `/img/banner-tile.svg`.
		expect(tile.attributes('src')).toMatch(/\/img\/banner-tile\.svg$/)
		expect(tile.attributes('width')).toBe('36')
		expect(tile.attributes('height')).toBe('36')
		expect(tile.attributes('alt')).toBe('')
		expect(banner.element.firstElementChild).toBe(tile.element)

		const title = banner.find('[data-field="banner-title"]')
		expect(title.element.tagName).toBe('H1')
		expect(title.text()).toBe('NC Litter')
		// Only one tile on the page: it left the strip.
		expect(wrapper.findAll('img[data-field="banner-tile"]')).toHaveLength(1)
	})

	it('shows the unit name as the subtitle', () => {
		const wrapper = mountWith(AppShell, { propsData: { state: stateDto({ name: 'Poop Roller' }), connected: true } })
		expect(wrapper.find('[data-field="banner-subtitle"]').text()).toBe('Poop Roller')
	})

	it('falls back to "Litter-Robot 4" before any unit has reported', () => {
		const noState = mountWith(AppShell, { propsData: { state: null } })
		expect(noState.find('[data-field="banner-subtitle"]').text()).toBe('Litter-Robot 4')

		const noName = mountWith(AppShell, { propsData: { state: stateDto({ name: '' }) } })
		expect(noName.find('[data-field="banner-subtitle"]').text()).toBe('Litter-Robot 4')
	})

	it('keeps the full status strip directly beneath the banner', () => {
		const wrapper = mountWith(AppShell, {
			propsData: { state: stateDto({ name: 'Poop Roller' }), connected: true, stale: true },
		})
		const banner = wrapper.find('[data-testid="app-banner"]').element
		const strip = wrapper.find('[data-testid="status-strip"]')
		expect(strip.exists()).toBe(true)
		expect(banner.nextElementSibling).toBe(strip.element)
		// Live state is still spelled out in the strip, not hidden in tooltips.
		for (const field of ['status', 'drawer', 'litter', 'last-seen', 'connection']) {
			expect(strip.find(`[data-field="${field}"]`).text().length).toBeGreaterThan(0)
		}
		expect(strip.find('.nc-litter-chip--name').text()).toBe('Poop Roller')
		expect(strip.find('[data-field="last-seen"]').classes()).toContain('warn')
	})

	it('renders the actions slot only when a caller fills it', () => {
		const bare = mountWith(AppShell, { propsData: { state: stateDto() } })
		expect(bare.find('.nc-litter-banner__actions').exists()).toBe(false)

		const withAction = mountWith(AppShell, {
			propsData: { state: stateDto() },
			slots: { 'banner-actions': '<button data-field="x-action">Go</button>' },
		})
		expect(withAction.find('.nc-litter-banner__actions [data-field="x-action"]').exists()).toBe(true)
	})
})

describe('AppShell', () => {
	it('keeps a dismissable banner for a rejected command', async () => {
		const wrapper = mountWith(AppShell, {
			propsData: {
				state: stateDto(),
				actionError: { action: 'set_wait_time', message: 'wait_time_invalid: must be one of 3,7,15,25,30' },
			},
		})
		const banner = wrapper.find('[data-testid="action-error"]')
		expect(banner.exists()).toBe(true)
		expect(banner.text()).toContain('wait_time_invalid')
		expect(banner.find('.stub-heading').text()).toBe('set wait time was not accepted')

		await wrapper.find('[data-field="dismiss-action-error"]').trigger('click')
		expect(wrapper.emitted('dismiss-action-error')).toHaveLength(1)
	})

	it('shows no banner when nothing has failed', () => {
		const wrapper = mountWith(AppShell, { propsData: { state: stateDto() } })
		expect(wrapper.find('[data-testid="action-error"]').exists()).toBe(false)
		expect(wrapper.find('[data-testid="read-error"]').exists()).toBe(false)
		expect(wrapper.find('[data-testid="bridge-unreachable"]').exists()).toBe(false)
	})

	it('shows the bridge-unreachable banner when bridge_ok is false', () => {
		const wrapper = mountWith(AppShell, {
			propsData: {
				state: stateDto({
					name: 'Poop Roller',
					connection_health: { bridge_ok: false },
				}),
			},
		})
		const banner = wrapper.find('[data-testid="bridge-unreachable"]')
		expect(banner.exists()).toBe(true)
		expect(banner.text()).toContain('Poop Roller')
	})
})

describe('SettingsView', () => {
	beforeEach(() => {
		vi.clearAllMocks()
		api.getState.mockResolvedValue(stateDto())
		api.getSettings.mockResolvedValue(settingsBlock())
	})

	/** @returns {Promise<object>} a mounted SettingsView with the live state loaded */
	async function mountSettings(settings = settingsBlock()) {
		const pinia = createPinia()
		setActivePinia(pinia)
		api.getSettings.mockResolvedValue(settings)
		const store = useDeviceStore()
		await store.init({}, { live: false })
		// Prime the settings before mounting: the component's own `mounted()` is
		// async, so a couple of nextTicks are not enough to guarantee it has landed.
		await store.loadSettings()
		const wrapper = mount(SettingsView, { pinia })
		await wrapper.vm.$nextTick()
		await wrapper.vm.$nextTick()
		return { wrapper, store }
	}

	it('renders the sleep window READ-ONLY, with no save control', async () => {
		const { wrapper } = await mountSettings()

		// No editable time inputs, no switch, no Save button for something the unit
		// cannot be told. It used to render all three and then silently revert.
		expect(wrapper.find('[data-field="sleep-start"]').exists()).toBe(false)
		expect(wrapper.find('[data-field="sleep-end"]').exists()).toBe(false)
		expect(wrapper.find('[data-field="sleep-enabled"]').exists()).toBe(false)
		expect(wrapper.text()).not.toContain('Save sleep window')

		expect(wrapper.find('[data-field="sleep-readonly"]').exists()).toBe(true)
		expect(wrapper.find('[data-field="sleep-window-note"]').text()).toMatch(/Whisker mobile app/)
	})

	it('offers the editor when a unit reports the window IS writable', async () => {
		const { wrapper } = await mountSettings(settingsBlock({
			sleep_writable: true,
			sleep: { enabled: true, start_time: '22:00', end_time: '06:00', writable: true },
		}))
		expect(wrapper.find('[data-field="sleep-start"]').exists()).toBe(true)
		expect(wrapper.text()).toContain('Save sleep window')
	})

	it('reports FAILURE, not "Saved", when the unit does not take the change', async () => {
		const { wrapper } = await mountSettings()
		api.setSettings.mockResolvedValue({
			ok: true,
			settings: settingsBlock(),
			errors: {},
		})

		wrapper.vm.form.nightLight = true
		await wrapper.vm.savePrefs()
		await wrapper.vm.$nextTick()

		expect(wrapper.text()).not.toMatch(/written to/i)
		expect(wrapper.text()).toMatch(/did not accept/i)
		expect(wrapper.text()).toContain('Night light')
		expect(wrapper.text()).toContain('not applied by the unit')
	})

	it('says "written" only when the readback agrees', async () => {
		const { wrapper } = await mountSettings()
		api.setSettings.mockResolvedValue({
			ok: true,
			settings: settingsBlock({ night_light: true }),
			errors: {},
		})
		api.getState.mockResolvedValue(stateDto({ night_light: true }))

		wrapper.vm.form.nightLight = true
		await wrapper.vm.savePrefs()
		await wrapper.vm.$nextTick()

		expect(wrapper.text()).toMatch(/Preferences confirmed on/)
	})

	it('exposes the power control the unit says it supports, behind a confirm', async () => {
		const { wrapper } = await mountSettings()
		expect(wrapper.find('[data-field="power-toggle"]').text()).toContain('Turn the unit off')
		// Nothing is sent until the dialog is confirmed.
		await wrapper.find('[data-field="power-toggle"]').trigger('click')
		expect(api.postAction).not.toHaveBeenCalled()

		await wrapper.find('[data-field="power-confirm"]').trigger('click')
		expect(api.postAction).toHaveBeenCalledWith('power_off', 1, {})
	})
})

describe('sensor trust in the status chips', () => {
	// A plausible-looking number from a broken sensor is worse than a dash: it
	// invites action. The drawer sensor that failed in August 2026 read a confident
	// "100% full" while swinging to 0 and back every few minutes, and the app
	// dutifully sent four drawer-full notifications on the strength of it.
	it('shows a percentage while the sensor is trusted', () => {
		const wrapper = mountWith(StatusStrip, {
			propsData: {
				state: stateDto({ drawer_level_pct: 42, litter_level_pct: 70 }),
				connected: true,
			},
		})
		expect(wrapper.find('[data-field="drawer"]').text()).toContain('42% full')
		expect(wrapper.find('[data-field="litter"]').text()).toContain('70% left')
	})

	it('replaces the number with a fault marker when the sensor is distrusted', () => {
		const wrapper = mountWith(StatusStrip, {
			propsData: {
				state: stateDto({ drawer_level_pct: 100, litter_level_pct: 0 }),
				connected: true,
				sensorTrust: { drawer: false, litter: false },
			},
		})
		const drawer = wrapper.find('[data-field="drawer"]')
		expect(drawer.text()).toContain('sensor fault')
		expect(drawer.text()).not.toContain('100')
		expect(drawer.classes()).toContain('danger')

		const litter = wrapper.find('[data-field="litter"]')
		expect(litter.text()).toContain('sensor fault')
		expect(litter.text()).not.toContain('0%')
	})

	it('trusts both sensors when no trust map is supplied', () => {
		// An older bridge, or a fresh install with no history, must behave exactly as
		// before rather than accusing every sensor of being broken.
		const wrapper = mountWith(StatusStrip, {
			propsData: { state: stateDto({ drawer_level_pct: 12 }), connected: true },
		})
		expect(wrapper.find('[data-field="drawer"]').text()).toContain('12% full')
	})
})

describe('MaintenanceHints evidence', () => {
	it('lists the measurements behind an advisory', () => {
		const wrapper = mountWith(MaintenanceHints, {
			propsData: {
				hints: [{
					id: 'drawer_sensor_implausible',
					severity: 'error',
					title: 'The waste-drawer sensor is misreporting',
					detail: 'The drawer level has jumped and back again.',
					action: 'Check the sensor window.',
				}],
				evidence: ['drawer level reversed by 60+ points twice within 5 minutes'],
			},
		})
		const block = wrapper.find('[data-testid="sensor-evidence"]')
		expect(block.exists()).toBe(true)
		expect(block.text()).toContain('reversed by 60+ points')
		// The remedy must read as a remedy, not as the explanation.
		expect(wrapper.text()).toContain('Check the sensor window.')
	})

	it('omits the evidence block when there is nothing measured to show', () => {
		const wrapper = mountWith(MaintenanceHints, {
			propsData: { hints: [{ id: 'x', title: 'Something', detail: 'else' }] },
		})
		expect(wrapper.find('[data-testid="sensor-evidence"]').exists()).toBe(false)
	})
})

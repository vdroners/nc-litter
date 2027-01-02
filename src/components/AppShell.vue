<template>
	<div :class="['nc-litter-app-shell', { 'is-cleaning': isCleaning }]">
		<!-- NC family banner, laid out like the NC-GCS app shell: colour tile,
		     app name, unit name, then room for actions. Live state stays in the
		     status strip directly beneath. -->
		<header class="nc-litter-banner" data-testid="app-banner">
			<!-- Decorative (alt=""): the app name sits right next to it. -->
			<img
				class="nc-litter-banner__tile"
				:src="tileUrl"
				alt=""
				width="36"
				height="36"
				data-field="banner-tile">
			<h1 class="nc-litter-banner__title" data-field="banner-title">
				NC Litter
			</h1>
			<span class="nc-litter-banner__subtitle" data-field="banner-subtitle">{{ unitName }}</span>
			<span v-if="$slots['banner-actions']" class="nc-litter-banner__actions">
				<slot name="banner-actions" />
			</span>
		</header>

		<StatusStrip
			:state="state"
			:age-s="ageS"
			:connected="connected"
			:stale="stale"
			:sensor-trust="sensorTrust"
			@open-drawer="$emit('open-drawer')" />

		<nav class="nc-litter-nav" aria-label="NC Litter sections">
			<button
				v-for="item in tabs"
				:key="item.id"
				:class="{ active: tab === item.id }"
				:aria-current="tab === item.id ? 'page' : null"
				:data-tab="item.id"
				type="button"
				@click="$emit('update:tab', item.id)">
				{{ item.label }}
			</button>
		</nav>

		<main class="nc-litter-main">
			<!-- Nextcloud cannot reach the bridge at all. Blank gauges look like
			     "no data" rather than "lost link" without this banner. -->
			<NcNoteCard
				v-if="bridgeUnreachable"
				type="error"
				heading="Can't reach the bridge"
				data-testid="bridge-unreachable">
				<p>
					Nextcloud can't reach the {{ deviceName }} bridge, so the readings below
					are blank rather than out of date. The Litter-Robot itself may be fine —
					this is the link between Nextcloud and the bridge service.
				</p>
				<p class="nc-litter-muted">
					Usually a restarted container that lost its network attachment. Run
					<code>make bridge-up</code> in the app directory, or open Connection
					health for details.
				</p>
			</NcNoteCard>
			<!--
				A rejected COMMAND is sticky: it stays until it is dismissed. It used to
				share one field with read errors, and `loadState()` clears those on every
				successful poll — so a failed command's banner was wiped within three
				seconds, usually before anyone had read it.
			-->
			<NcNoteCard
				v-if="actionError"
				type="error"
				:heading="actionErrorHeading"
				data-testid="action-error">
				{{ actionError.message }}
				<div class="nc-litter-actions">
					<NcButton type="tertiary" data-field="dismiss-action-error" @click="$emit('dismiss-action-error')">
						Dismiss
					</NcButton>
				</div>
			</NcNoteCard>
			<NcNoteCard v-if="error" type="error" :heading="'Something went wrong'" data-testid="read-error">
				{{ error }}
			</NcNoteCard>
			<slot />
		</main>

		<ConnectionHealthDrawer
			:open="drawerOpen"
			:state="state"
			:transport="transport"
			:can-admin="canAdmin"
			@close="$emit('close-drawer')"
			@retry="$emit('retry-connect')" />
	</div>
</template>

<script>
import { imagePath } from '@nextcloud/router'
import { NcButton, NcNoteCard } from '@nextcloud/vue'

import ConnectionHealthDrawer from './ConnectionHealthDrawer.vue'
import StatusStrip from './StatusStrip.vue'
import { isBridgeUnreachable, statusKey } from '../utils/format.js'

// No Location tab: the LR4 reports no position and no floor map, so there is nothing
// honest to put on one.
const TABS = [
	{ id: 'dashboard', label: 'Dashboard' },
	{ id: 'history', label: 'History' },
	{ id: 'settings', label: 'Settings' },
]

/**
 * Shell layout from the plan: the NC family banner (tile, app name, unit name),
 * the sticky status strip, section nav, the active view in the default slot,
 * and the connection-health drawer.
 *
 * Slot `banner-actions`: optional controls at the right of the banner.
 */
export default {
	name: 'AppShell',

	components: { ConnectionHealthDrawer, NcButton, NcNoteCard, StatusStrip },

	props: {
		state: {
			type: Object,
			default: null,
		},
		ageS: {
			type: Number,
			default: 0,
		},
		connected: {
			type: Boolean,
			default: false,
		},
		stale: {
			type: Boolean,
			default: false,
		},
		/** `sensor_health.trust`, forwarded to the level chips. */
		sensorTrust: {
			type: Object,
			default: () => ({}),
		},
		drawerOpen: {
			type: Boolean,
			default: false,
		},
		tab: {
			type: String,
			default: 'dashboard',
		},
		transport: {
			type: String,
			default: 'idle',
		},
		canAdmin: {
			type: Boolean,
			default: false,
		},
		/** Transient read failure — the next successful poll clears it. */
		error: {
			type: String,
			default: null,
		},
		/**
		 * Sticky command failure: `{ action, message }`. Only the dismiss button
		 * clears it.
		 *
		 * @type {object|null}
		 */
		actionError: {
			type: Object,
			default: null,
		},
	},

	data() {
		return {
			tabs: TABS,
			tileUrl: imagePath('nc_litter', 'banner-tile.svg'),
		}
	},

	computed: {
		/** True when Nextcloud cannot reach the bridge at all. */
		bridgeUnreachable() {
			return isBridgeUnreachable(this.state)
		},

		/**
		 * Banner subtitle: the same name the status strip's name chip shows, with
		 * the same fallback while no unit has reported yet.
		 */
		unitName() {
			return (this.state && this.state.name) || 'Litter-Robot 4'
		},

		/** Unit display name for the bridge-unreachable note. */
		deviceName() {
			return (this.state && this.state.name) || 'Litter-Robot'
		},

		/** Names the command that failed, so the banner is not just "went wrong". */
		actionErrorHeading() {
			const action = (this.actionError && this.actionError.action) || ''
			return action
				? `${action.replace(/_/g, ' ')} was not accepted`
				: 'That command was not accepted'
		},

		/** Warms the whole page while a cycle is genuinely running. */
		isCleaning() {
			const key = statusKey(this.state)
			return key === 'cleaning' || key === 'emptying'
		},
	},
}
</script>

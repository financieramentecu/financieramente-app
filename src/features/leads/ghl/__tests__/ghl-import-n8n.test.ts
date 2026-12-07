import { describe, expect, it } from 'vitest'
import { isAllowedGhlImportWebhookPath } from '../ghl-import-n8n'

describe('isAllowedGhlImportWebhookPath', () => {
	it('accepts the test webhook only in QA', () => {
		expect(isAllowedGhlImportWebhookPath('/webhook-test/qa-ghl', 'qa')).toBe(
			true
		)
		expect(
			isAllowedGhlImportWebhookPath('/webhook-test/qa-ghl', 'production')
		).toBe(false)
		expect(isAllowedGhlImportWebhookPath('/webhook/qa-ghl', 'production')).toBe(
			true
		)
	})
})

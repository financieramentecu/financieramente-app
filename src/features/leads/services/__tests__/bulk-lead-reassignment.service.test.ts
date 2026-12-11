import { beforeEach, expect, it, vi } from 'vitest'
import {
	getReassignmentScope,
	reassignLeadPortfolio,
} from '../bulk-lead-reassignment.service'
import { logAuditEvent } from '@/features/auth/lib/audit-logger'
import { propagatePersonGroupOwner } from '../lead-person-group.service'

const tx = vi.hoisted(() => ({
	user: { count: vi.fn() },
	$queryRaw: vi.fn(),
	lead: { count: vi.fn(), findMany: vi.fn() },
	leadLink: { findFirst: vi.fn() },
}))
const transaction = vi.hoisted(() => vi.fn())
vi.mock('@/lib/prisma', () => ({
	prisma: { ...tx, $transaction: transaction },
}))
vi.mock('../lead-person-group.service', () => ({
	propagatePersonGroupOwner: vi.fn(),
}))
vi.mock('@/features/auth/lib/audit-logger', () => ({
	AuditAction: { LEAD_OWNER_ASSIGNED: 'LEAD_OWNER_ASSIGNED' },
	logAuditEvent: vi.fn(),
}))

const leader = { idUser: 1, manageableUserIds: [1, 2, 3] }
const ctx = { userId: 1, email: 'lider@example.com' }

beforeEach(() => {
	vi.resetAllMocks()
	transaction.mockImplementation((callback) => callback(tx))
	tx.user.count.mockResolvedValue(2)
	tx.$queryRaw.mockResolvedValue([])
	tx.lead.count.mockResolvedValue(2)
	tx.leadLink.findFirst.mockResolvedValue(null)
})

it('limits leaders to manageable descendants and requires the explicit global grant', async () => {
	await expect(getReassignmentScope(leader)).resolves.toEqual({ idUser: { in: [2, 3] } })
	await expect(getReassignmentScope({ ...leader, canReassignAnyStrategy: true })).resolves.toEqual({})
	expect(tx.$queryRaw).not.toHaveBeenCalled()
})

it('uses only descendants when company-wide management lacks the global reassignment grant', async () => {
	const actor = { ...leader, manageableUserIds: [] }
	tx.$queryRaw.mockResolvedValue([{ id_user: 1 }, { id_user: 2 }, { id_user: 3 }])
	await expect(getReassignmentScope(actor)).resolves.toEqual({ idUser: { in: [2, 3] } })

	tx.user.count.mockResolvedValue(1)
	await expect(reassignLeadPortfolio(actor, 2, 4, 2, ctx)).rejects.toMatchObject({ status: 403 })
	expect(tx.user.count).toHaveBeenCalledWith({
		where: {
			AND: [{ idUser: { in: [2, 3] } }, { OR: [{ idUser: 2 }, { idUser: 4, active: true }] }],
		},
	})
	expect(propagatePersonGroupOwner).not.toHaveBeenCalled()
})

it('does not widen scope for a company-wide manager without descendants', async () => {
	tx.$queryRaw.mockResolvedValue([{ id_user: 1 }])
	await expect(getReassignmentScope({ ...leader, manageableUserIds: [] })).resolves.toEqual({ idUser: { in: [] } })
})

it.each([
	[2, 4],
	[4, 3],
])('rejects a portfolio outside the team (%i → %i)', async (source, target) => {
	tx.user.count.mockResolvedValue(1)
	await expect(
		reassignLeadPortfolio(leader, source, target, 2, ctx)
	).rejects.toMatchObject({ status: 403 })
	expect(tx.user.count).toHaveBeenCalledWith({
		where: {
			AND: [
				{ idUser: { in: [2, 3] } },
				{ OR: [{ idUser: source }, { idUser: target, active: true }] },
			],
		},
	})
	expect(tx.lead.count).not.toHaveBeenCalled()
	expect(propagatePersonGroupOwner).not.toHaveBeenCalled()
})

it('allows an inactive source and records the audit inside the transfer transaction', async () => {
	tx.lead.findMany.mockResolvedValue([{ idLead: 11 }, { idLead: 12 }])
	await expect(reassignLeadPortfolio(leader, 2, 3, 2, ctx)).resolves.toEqual({
		count: 2,
	})
	expect(tx.user.count).toHaveBeenCalledWith({
		where: { AND: [{ idUser: { in: [2, 3] } }, { OR: [{ idUser: 2 }, { idUser: 3, active: true }] }] },
	})
	expect(logAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ userId: ctx.userId }), tx)
	expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
		isolationLevel: 'Serializable',
		timeout: 30_000,
	})
	expect(tx.lead.findMany).toHaveBeenCalledWith(
		expect.objectContaining({ where: { idUser: 2, active: true } })
	)
	expect(propagatePersonGroupOwner).toHaveBeenCalledWith(
		tx,
		[11, 12],
		3,
		{
			source: 'MANUAL',
			idActor: 1,
			actorLabel: ctx.email,
		},
		expect.any(Date)
	)
})

it('rejects a changed portfolio and active links outside it before updating anything', async () => {
	await expect(
		reassignLeadPortfolio(leader, 2, 3, 1, ctx)
	).rejects.toMatchObject({ status: 409 })
	tx.leadLink.findFirst.mockResolvedValue({ lead: { idLead: 11, idUser: 2 }, relatedLead: { idLead: 12 } })
	await expect(
		reassignLeadPortfolio(leader, 2, 3, 2, ctx)
	).rejects.toMatchObject({ status: 409 })
	expect(propagatePersonGroupOwner).not.toHaveBeenCalled()
})

it('moves only the selected active leads assigned to the source', async () => {
	tx.lead.count.mockResolvedValue(1)
	tx.lead.findMany.mockResolvedValue([{ idLead: 12 }])
	await expect(
		reassignLeadPortfolio(leader, 2, 3, 1, ctx, [12])
	).resolves.toEqual({ count: 1 })
	const where = { idUser: 2, active: true, idLead: { in: [12] } }
	expect(tx.lead.count).toHaveBeenCalledWith({ where })
	expect(tx.lead.findMany).toHaveBeenCalledWith(
		expect.objectContaining({ where })
	)
	expect(tx.leadLink.findFirst).toHaveBeenCalledWith(
		expect.objectContaining({
			where: expect.objectContaining({
				OR: expect.arrayContaining([
					{
						lead: where,
						relatedLead: {
							active: true,
							OR: [
								{ idUser: null },
								{ idUser: { not: 2 } },
								{ idLead: { notIn: [12] } },
							],
						},
					},
				]),
			}),
		})
	)
	expect(propagatePersonGroupOwner).toHaveBeenCalledWith(
		tx,
		[12],
		3,
		expect.any(Object),
		expect.any(Date)
	)
})

it('rejects the entire selection if any selected lead moved or a linked lead was omitted', async () => {
	tx.lead.count.mockResolvedValueOnce(1)
	await expect(
		reassignLeadPortfolio(leader, 2, 3, 2, ctx, [11, 12])
	).rejects.toMatchObject({ status: 409 })
	tx.leadLink.findFirst.mockResolvedValue({ lead: { idLead: 11, idUser: 2 }, relatedLead: { idLead: 12 } })
	await expect(
		reassignLeadPortfolio(leader, 2, 3, 2, ctx, [11, 12])
	).rejects.toMatchObject({ status: 409 })
	expect(propagatePersonGroupOwner).not.toHaveBeenCalled()
})

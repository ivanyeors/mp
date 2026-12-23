import { after, NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/server'
import { secretMatches } from '@/lib/auth/secret'
import { MP_CONFIG_TELEGRAM_CHAT_ID } from '@/lib/telegram/notify'
import { handleReviewUpdate, isReviewUpdate } from '@/lib/reviews/telegram-handler'
import { handleInboxUpdate, isInboxUpdate } from '@/lib/social-inbox/telegram-handler'
import { handleChatReplyUpdate, isChatReplyCandidate } from '@/lib/support/chat-telegram'
import { loadNeckSupports, NOT_COUNTED } from '@/lib/inventory/neck-supports'
import { isNeckSupportItem } from '@/lib/spatial-fillings/filling-groups'
import { loadAlterationBases } from '@/lib/inventory/alteration-bases'
import { buildableFrom, madeWhenUsedText } from '@/lib/inventory/made-when-used'
import { getInventoryItemDisplayLabel } from '@/app/[lang]/settings/inventory/item-label'

export const runtime = 'nodejs'
export const maxDuration = 120

type TelegramUpdate = {
  update_id: number
  message?: {
    message_id: number
    chat: { id: number; type: string; title?: string; username?: string; first_name?: string; last_name?: string }
    from?: { id: number; is_bot?: boolean; username?: string; first_name?: string; last_name?: string }
    text?: string
    caption?: string
    reply_to_message?: { message_id: number; text?: string; caption?: string }
  }
  callback_query?: {
    id: string
    from: { id: number }
    message?: { message_id: number; chat: { id: number } }
    data?: string
  }
}

function getEnv(name: string): string {
  const val = process.env[name]
  if (!val) throw new Error(`Missing required env var: ${name}`)
  return val
}

function parseAllowedChats(): Set<number> {
  const raw = process.env.TELEGRAM_ALLOWED_CHATS || String(MP_CONFIG_TELEGRAM_CHAT_ID)
  const ids = raw
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .map(n => Number(n))
    .filter(n => Number.isFinite(n))
  return new Set(ids)
}

type InlineKeyboardButton = { text: string; callback_data: string }
type InlineKeyboardMarkup = { inline_keyboard: InlineKeyboardButton[][] }
type ReplyMarkup = InlineKeyboardMarkup

async function sendTelegramMessage(chatId: number, text: string, replyMarkup?: ReplyMarkup) {
  const token = getEnv('TELEGRAM_BOT_TOKEN')
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, reply_markup: replyMarkup }),
    cache: 'no-store',
  })
  if (!res.ok) {
    console.error('Failed to send Telegram message', await res.text())
  }
}

async function editTelegramMessage(chatId: number, messageId: number, text: string, replyMarkup?: ReplyMarkup) {
  const token = getEnv('TELEGRAM_BOT_TOKEN')
  const res = await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, message_id: messageId, text, reply_markup: replyMarkup }),
    cache: 'no-store',
  })
  if (!res.ok) {
    console.error('Failed to edit Telegram message', await res.text())
  }
}

async function answerCallback(callbackId: string) {
  const token = getEnv('TELEGRAM_BOT_TOKEN')
  await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ callback_query_id: callbackId }),
    cache: 'no-store',
  })
}

function helpText(): string {
  return [
    'Commands:',
    '/help – show this help',
    '/stock – interactive stock and actions',
    '',
    'Codes:',
    'Pillow: mpxs | mps | mpm | mpl | mpxl',
    'Part (examples): mp.xs.cov | mb.s.cov | fil.6d.l',
  ].join('\n')
}

function normalizeTelegramCommand(cmdRaw: string): string {
  const cmd = (cmdRaw || '').trim().toLowerCase()
  if (!cmd) return ''
  const base = cmd.split('@')[0] || ''
  return base
}

type ResolvedIdentifier =
  | { kind: 'item-id'; itemId: number }
  | { kind: 'item-code'; category: string; size?: string | null; subtype?: string | null }
  | { kind: 'product'; size: 'XS' | 'S' | 'M' | 'L' | 'XL' }

function mapSizeToken(tok: string): 'XS' | 'S' | 'M' | 'L' | 'XL' | null {
  const t = tok.toLowerCase()
  if (t === 'xs') return 'XS'
  if (t === 's') return 'S'
  if (t === 'm') return 'M'
  if (t === 'l') return 'L'
  if (t === 'xl') return 'XL'
  return null
}

function mapCategoryToken(tok: string): 'cover' | 'case' | 'protector' | 'filling' | null {
  const t = tok.toLowerCase()
  if (t === 'cov') return 'cover'
  if (t === 'cas') return 'case'
  if (t === 'pro') return 'protector'
  if (t === 'fil') return 'filling'
  return null
}

function mapFillingSubtype(two: string, three?: string): string | null {
  const a = (two || '').trim().toLowerCase()
  const rawB = (three || '').trim()
  if (!a) return null
  const gradeBaseMatch = a.match(/^(\d+d)(\+)?$/)
  if (!gradeBaseMatch) return null
  const grade = (gradeBaseMatch[1].toUpperCase() + (gradeBaseMatch[2] ? '+' : '')) as '3D' | '6D' | '3D+' | '6D+'

  const b = rawB.toUpperCase()
  if (!b) return null

  if (b === 'ROUND' || b === 'RND') return `${grade} (Round)`
  if (b === 'FOLDED' || b === 'FOLD') return `${grade} (Folded)`

  if (b === 'S') return `${grade} (S)`
  if (b === 'M') return `${grade} (M)`
  if (b === 'L') return `${grade} (L)`
  if (b === 'XL') return `${grade} (XL)`
  if (b === 'L+' || b === 'LPLUS' || b === 'L-PLUS' || b === 'L_PLUS') return `${grade} (L)`

  return null
}

function parseIdentifier(raw: string): ResolvedIdentifier | null {
  const s = (raw || '').trim()
  if (!s) return null
  if (/^\d+$/.test(s)) return { kind: 'item-id', itemId: Number(s) }

  const lower = s.toLowerCase()
  if (/^mp(xs|s|m|l|xl)$/.test(lower)) {
    const sizeTok = lower.replace(/^mp/, '')
    const size = mapSizeToken(sizeTok)
    if (size) return { kind: 'product', size }
  }

  const parts = lower.split('.')
  if (parts.length >= 2) {
    const [p1, p2, p3] = parts
    if (p1 === 'fil') {
      const subtype = mapFillingSubtype(p2, p3)
      if (subtype) return { kind: 'item-code', category: 'filling', subtype, size: null }
      return null
    }
    if ((p1 === 'mp' || p1 === 'mb') && p2 && p3) {
      const size = mapSizeToken(p2)
      const cat = mapCategoryToken(p3)
      if (size && cat && cat !== 'filling') return { kind: 'item-code', category: cat, size, subtype: null }
      return null
    }
  }
  return null
}

async function resolveItemId(admin: ReturnType<typeof supabaseAdmin>, ident: ResolvedIdentifier): Promise<number | null> {
  if (ident.kind === 'item-id') return ident.itemId
  if (ident.kind === 'item-code') {
    let q = admin.from('items').select('id').eq('category', ident.category)
    if (ident.size != null) q = q.eq('size', ident.size)
    if (ident.subtype != null) q = q.eq('subtype', ident.subtype)
    const { data, error } = await q.limit(1).maybeSingle()
    if (error) throw new Error(error.message)
    return data?.id ?? null
  }
  return null
}

async function onHandText(admin: ReturnType<typeof supabaseAdmin>, itemId: number): Promise<string> {
  const baseId = (await loadAlterationBases(admin, [itemId])).get(itemId)
  const { data: balances, error } = await admin
    .from('inventory_balances')
    .select('item_id,on_hand')
    .in('item_id', baseId === undefined ? [itemId] : [itemId, baseId])
  if (error) throw new Error(error.message)
  const onHand = (id: number) => Number(balances?.find((b) => Number(b.item_id) === id)?.on_hand ?? 0)
  const own = `On hand: ${onHand(itemId)}`
  if (baseId === undefined) return own
  const { data: base, error: baseErr } = await admin
    .from('items')
    .select('category,name,subtype,size')
    .eq('id', baseId)
    .maybeSingle()
  if (baseErr) throw new Error(baseErr.message)
  return `${own}\n${madeWhenUsedText(base ? getInventoryItemDisplayLabel(base) : 'the base filling', onHand(baseId))}`
}

async function handleCommand(chatId: number, text: string) {
  const [cmd, ...args] = text.trim().split(/\s+/)
  const name = normalizeTelegramCommand(cmd)

  try {
    if (name === '/help' || name === '/start') {
      await sendTelegramMessage(chatId, helpText())
      return
    }

    if (name === '/whoami') {
      await sendTelegramMessage(chatId, `Chat ID: ${chatId}`)
      return
    }

    if (name === '/stock_menu') {
      const kb: InlineKeyboardMarkup = {
        inline_keyboard: [
          [ { text: 'Pillows', callback_data: 'pillows' } ],
          [ { text: 'Parts', callback_data: 'parts' } ],
        ],
      }
      await sendTelegramMessage(chatId, 'Select a category:', kb)
      return
    }

    if (name === '/stock') {
      if (!args.length) {
        const kb: InlineKeyboardMarkup = {
          inline_keyboard: [
            [ { text: 'Pillows', callback_data: 'pillows' } ],
            [ { text: 'Bolster', callback_data: 'bolster' } ],
            [ { text: 'Parts', callback_data: 'parts' } ],
          ],
        }
        await sendTelegramMessage(chatId, 'Select a category:', kb)
        return
      }
      const admin = supabaseAdmin()
      const ident = parseIdentifier(args[0] || '')
      if (!ident) return sendTelegramMessage(chatId, 'Usage: /stock')

      if (ident.kind === 'product') {
        const { data: product, error: pErr } = await admin
          .from('pillow_products')
          .select('id,size')
          .eq('size', ident.size)
          .eq('kind', 'basic')
          .maybeSingle()
        if (pErr) throw new Error(pErr.message)
        if (!product) return sendTelegramMessage(chatId, `Unknown pillow size: ${ident.size}`)
        const { data: build, error: bErr } = await admin
          .from('product_buildable')
          .select('buildable')
          .eq('product_id', product.id)
          .maybeSingle()
        if (bErr) throw new Error(bErr.message)
        const buildable = build?.buildable ?? 0
        await sendTelegramMessage(chatId, `Pillow ${product.size}\nBuildable: ${buildable}`)
        return
      }

      const itemId = await resolveItemId(admin, ident)
      if (!itemId) return sendTelegramMessage(chatId, 'Item not found for given code')
      const { data: item, error: itemErr } = await admin
        .from('items')
        .select('id,category,name,subtype,size')
        .eq('id', itemId)
        .maybeSingle()
      if (itemErr) throw new Error(itemErr.message)
      const label = item ? [item.category, item.name, item.subtype, item.size].filter(Boolean).join(' ') : `Item #${itemId}`
      if (item && isNeckSupportItem(item)) return sendTelegramMessage(chatId, `${label}\n${NOT_COUNTED}`)
      await sendTelegramMessage(chatId, `${label}\n${await onHandText(admin, itemId)}`)
      return
    }

    await sendTelegramMessage(chatId, 'Unknown command. Send /help for usage.')
  } catch (err) {
    console.error('Command error:', err)
    const message = err instanceof Error ? err.message : 'unexpected error'
    await sendTelegramMessage(chatId, `Error: ${message}`)
  }
}

async function handleCallback(update: TelegramUpdate) {
  const cq = update.callback_query!
  const chatId = cq.message?.chat.id
  const messageId = cq.message?.message_id
  const data = cq.data || ''
  if (!chatId || !messageId) {
    await answerCallback(cq.id)
    return
  }
  const admin = supabaseAdmin()

  try {
    if (data === 'menu' || data === 'root') {
      const kb: InlineKeyboardMarkup = {
        inline_keyboard: [
          [ { text: 'Pillows', callback_data: 'pillows' } ],
          [ { text: 'Bolster', callback_data: 'bolster' } ],
          [ { text: 'Parts', callback_data: 'parts' } ],
        ],
      }
      await editTelegramMessage(chatId, messageId, 'Select a category:', kb)
      await answerCallback(cq.id)
      return
    }

    if (data === 'pillows') {
      const kb: InlineKeyboardMarkup = {
        inline_keyboard: [
          [ { text: 'XS', callback_data: 'pill:XS' }, { text: 'S', callback_data: 'pill:S' } ],
          [ { text: 'M', callback_data: 'pill:M' }, { text: 'L', callback_data: 'pill:L' } ],
          [ { text: 'XL', callback_data: 'pill:XL' } ],
          [ { text: '« Back', callback_data: 'menu' } ],
        ],
      }
      await editTelegramMessage(chatId, messageId, 'Pillows – choose size:', kb)
      await answerCallback(cq.id)
      return
    }

    if (data.startsWith('pill:')) {
      const size = data.split(':')[1] as 'XS'|'S'|'M'|'L'|'XL'
      const { data: product } = await admin
        .from('pillow_products')
        .select('id,size')
        .eq('size', size)
        .eq('kind', 'basic')
        .maybeSingle()
      let buildable = 0
      if (product) {
        const { data: buildRec } = await admin
          .from('product_buildable')
          .select('buildable')
          .eq('product_id', product.id)
          .maybeSingle()
        buildable = buildRec?.buildable ?? 0
      }
      const kb: InlineKeyboardMarkup = {
        inline_keyboard: [
          [ { text: '« Back', callback_data: 'pillows' } ],
          [ { text: '« Main', callback_data: 'menu' } ],
        ],
      }
      await editTelegramMessage(chatId, messageId, `Pillow ${size}\nBuildable: ${buildable}`, kb)
      await answerCallback(cq.id)
      return
    }

    if (data === 'parts') {
      const kb: InlineKeyboardMarkup = {
        inline_keyboard: [
          [ { text: 'Cover', callback_data: 'pcat:cover' }, { text: 'Case', callback_data: 'pcat:case' } ],
          [ { text: 'Protector', callback_data: 'pcat:protector' }, { text: 'Filling', callback_data: 'pcat:filling' } ],
          [ { text: '« Back', callback_data: 'menu' } ],
        ],
      }
      await editTelegramMessage(chatId, messageId, 'Parts – choose category:', kb)
      await answerCallback(cq.id)
      return
    }

    if (data === 'bolster') {
      const kb: InlineKeyboardMarkup = {
        inline_keyboard: [
          [ { text: 'Short (0.8m)', callback_data: 'bol:short' } ],
          [ { text: 'Medium (1.0m)', callback_data: 'bol:medium' } ],
          [ { text: 'Long (1.2m)', callback_data: 'bol:long' } ],
          [ { text: '« Back', callback_data: 'menu' } ],
        ],
      }
      await editTelegramMessage(chatId, messageId, 'Bolster – choose length:', kb)
      await answerCallback(cq.id)
      return
    }

    if (data.startsWith('bol:')) {
      const variant = data.split(':')[1] as 'short'|'medium'|'long'
      const { data: bomLines } = await admin
        .from('bolster_bom_lines')
        .select('item_id,quantity')
        .eq('variant', variant)
      const necks = await loadNeckSupports(admin, (bomLines ?? []).map(l => Number(l.item_id)))
      const lines = (bomLines ?? []).filter(l => !necks.has(Number(l.item_id)))
      const items = lines.map(l => l.item_id)
      let buildable = 0
      if (items.length > 0) {
        const bases = await loadAlterationBases(admin, items.map(Number))
        const { data: bals } = await admin
          .from('inventory_balances')
          .select('item_id,on_hand')
          .in('item_id', [...items, ...bases.values()])
        const map = new Map<number, number>()
        ;(bals ?? []).forEach(r => map.set(Number(r.item_id), Number(r.on_hand)))
        buildable = buildableFrom(
          lines.map(l => ({ item_id: Number(l.item_id), quantity: Number(l.quantity) })),
          id => map.get(id) ?? 0,
          id => bases.get(id) ?? null,
        )
      }
      const label = variant === 'short' ? 'Short (0.8m)' : variant === 'long' ? 'Long (1.2m)' : 'Medium (1.0m)'
      const kb: InlineKeyboardMarkup = {
        inline_keyboard: [
          [ { text: '« Back', callback_data: 'bolster' } ],
          [ { text: '« Main', callback_data: 'menu' } ],
        ],
      }
      await editTelegramMessage(chatId, messageId, `Bolster ${label}\nBuildable: ${buildable}`, kb)
      await answerCallback(cq.id)
      return
    }

    if (data.startsWith('pcat:')) {
      const cat = data.split(':')[1]
      if (cat === 'filling') {
        const { data: subs } = await admin.from('items').select('subtype').eq('category', 'filling').not('subtype', 'is', null)
        const unique = Array.from(new Set((subs || []).map(r => String(r.subtype))))
        const rows: InlineKeyboardButton[][] = []
        for (let i = 0; i < unique.length; i += 2) {
          const row: InlineKeyboardButton[] = [ { text: unique[i], callback_data: `fill:${unique[i]}` } ]
          if (unique[i+1]) {
            row.push({ text: unique[i+1], callback_data: `fill:${unique[i+1]}` })
          }
          rows.push(row)
        }
        rows.push([ { text: '« Back', callback_data: 'parts' } ])
        const kb: InlineKeyboardMarkup = { inline_keyboard: rows }
        await editTelegramMessage(chatId, messageId, 'Filling – choose subtype:', kb)
        await answerCallback(cq.id)
        return
      }
      const kb: InlineKeyboardMarkup = {
        inline_keyboard: [
          [ { text: 'XS', callback_data: `part:${cat}:XS` }, { text: 'S', callback_data: `part:${cat}:S` } ],
          [ { text: 'M', callback_data: `part:${cat}:M` }, { text: 'L', callback_data: `part:${cat}:L` } ],
          [ { text: 'XL', callback_data: `part:${cat}:XL` } ],
          [ { text: '« Back', callback_data: 'parts' } ],
        ],
      }
      await editTelegramMessage(chatId, messageId, `${cat[0].toUpperCase()}${cat.slice(1)} – choose size:`, kb)
      await answerCallback(cq.id)
      return
    }

    if (data.startsWith('part:')) {
      const [, cat, size] = data.split(':')
      const { data: item } = await admin.from('items').select('id').eq('category', cat).eq('size', size).maybeSingle()
      const itemId = item?.id
      let onHand = 0
      if (itemId) {
        const { data: bal } = await admin.from('inventory_balances').select('on_hand').eq('item_id', itemId).maybeSingle()
        onHand = bal?.on_hand ?? 0
      }
      const kb: InlineKeyboardMarkup = {
        inline_keyboard: [
          [ { text: '« Back', callback_data: `pcat:${cat}` } ],
          [ { text: '« Main', callback_data: 'menu' } ],
        ],
      }
      await editTelegramMessage(chatId, messageId, `${cat} ${size}\nOn hand: ${onHand}`, kb)
      await answerCallback(cq.id)
      return
    }

    if (data.startsWith('fill:')) {
      const subtype = data.substring(5)
      const { data: item } = await admin.from('items').select('id').eq('category', 'filling').eq('subtype', subtype).maybeSingle()
      const itemId = item?.id
      const stock = itemId ? await onHandText(admin, Number(itemId)) : 'On hand: 0'
      const kb: InlineKeyboardMarkup = {
        inline_keyboard: [
          [ { text: '« Back', callback_data: 'pcat:filling' } ],
          [ { text: '« Main', callback_data: 'menu' } ],
        ],
      }
      await editTelegramMessage(chatId, messageId, `Filling ${subtype}\n${stock}`, kb)
      await answerCallback(cq.id)
      return
    }

    const kb: InlineKeyboardMarkup = { inline_keyboard: [ [ { text: 'Pillows', callback_data: 'pillows' } ], [ { text: 'Bolster', callback_data: 'bolster' } ], [ { text: 'Parts', callback_data: 'parts' } ] ] }
    await editTelegramMessage(chatId, messageId, 'Select a category:', kb)
    await answerCallback(cq.id)
  } catch (err) {
    console.error('Callback error:', err)
    await answerCallback(cq.id)
  }
}

export async function GET() {
  return NextResponse.json({ ok: true })
}

export async function POST(req: NextRequest) {
  try {
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET
    if (secret || process.env.NODE_ENV === 'production') {
      if (!secretMatches(secret, req.headers.get('x-telegram-bot-api-secret-token'))) {
        console.warn('Telegram webhook rejected: missing or invalid secret token header')
        return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
      }
    }

    const allowed = parseAllowedChats()
    const update = (await req.json()) as TelegramUpdate

    if (isReviewUpdate(update)) {
      after(() => handleReviewUpdate(update))
      return NextResponse.json({ ok: true })
    }

    if (isInboxUpdate(update)) {
      after(() => handleInboxUpdate(update))
      return NextResponse.json({ ok: true })
    }

    if (isChatReplyCandidate(update)) {
      after(() => handleChatReplyUpdate(update))
      return NextResponse.json({ ok: true })
    }

    const msgChatId = update?.message?.chat?.id
    const cbChatId = update?.callback_query?.message?.chat?.id
    const text = update?.message?.text || ''

    const effectiveChatId = typeof cbChatId === 'number' ? cbChatId : msgChatId
    if (!effectiveChatId) return NextResponse.json({ ok: true }, { status: 200 })
    if (!allowed.has(effectiveChatId)) {
      console.warn('Telegram webhook rejected: chat not in TELEGRAM_ALLOWED_CHATS', effectiveChatId)
      return NextResponse.json({ ok: true }, { status: 200 })
    }

    if (update.callback_query?.data) {
      await handleCallback(update)
    } else if (text.startsWith('/')) {
      await handleCommand(effectiveChatId, text)
    }

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('Webhook error:', error)
    return NextResponse.json({ ok: true }, { status: 200 })
  }
}



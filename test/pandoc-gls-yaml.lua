--[[
pandoc-gls-yaml – acronyms defined in YAML, written as (+KEY)

Copyright (c) 2026 Nico Lindemann. MIT License, see LICENSE.
The (+KEY) syntax was introduced by tomncooper/pandoc-gls; this is an
independent implementation. See README.md for usage.
]]

PANDOC_VERSION:must_be_at_least '3.0'

local stringify = pandoc.utils.stringify
local ptype = pandoc.utils.type

local LATEX = { latex = true, beamer = true }
local HTML = {
  html = true, html4 = true, html5 = true, chunkedhtml = true,
  epub = true, epub2 = true, epub3 = true,
  revealjs = true, slidy = true, slideous = true, dzslides = true, s5 = true,
}

-- marker → is the first use spelled out?, is the first letter upper case?
local MODES = {
  ['+']  = { expand = true,  upper = false },
  ['++'] = { expand = true,  upper = true },
  ['-']  = { expand = false, upper = false },
  ['-+'] = { expand = false, upper = true },
}

-- "(", marker, optional "^", key, ")". Bytes >= 128 allow keys like "ÖPNV".
local TOKEN = '()%(([+-][+-]?)(%^?)([%w\128-\255][%w_\128-\255-]*)%)()'

local entries = {}  -- key → { key, short, long, shortpl, longpl }
local used = {}     -- keys already spelled out (all formats except LaTeX)
local warned = {}

local function warn(msg)
  io.stderr:write('[pandoc-gls-yaml] ' .. msg .. '\n')
end

------------------------------------------------------------------------
-- Reading the definitions
------------------------------------------------------------------------

local function to_inlines(value)
  if value == nil then return nil end
  if ptype(value) == 'Blocks' then return pandoc.utils.blocks_to_inlines(value) end
  if ptype(value) == 'Inlines' then return value end
  return pandoc.Inlines(stringify(value))
end

-- "KEY: long form" → short, long
local function split_flat(inlines)
  for i, el in ipairs(inlines) do
    if el.t == 'Str' and el.text:sub(-1) == ':' and i < #inlines then
      local short, long = pandoc.Inlines {}, pandoc.Inlines {}
      for j = 1, i - 1 do short:insert(inlines[j]) end
      if #el.text > 1 then short:insert(pandoc.Str(el.text:sub(1, -2))) end
      for j = i + 1, #inlines do
        if #long > 0 or (inlines[j].t ~= 'Space' and inlines[j].t ~= 'SoftBreak') then
          long:insert(inlines[j])
        end
      end
      if #short > 0 and #long > 0 then return short, long end
    end
  end
end

local function with_s(inlines)
  local out = pandoc.Inlines(inlines):clone()
  local last = out[#out]
  if last and last.t == 'Str' then
    out[#out] = pandoc.Str(last.text .. 's')
  else
    out:insert(pandoc.Str 's')
  end
  return out
end

local function read_entry(item)
  local short, long, key, shortpl, longpl
  local kind = ptype(item)
  if kind == 'Inlines' or kind == 'Blocks' or kind == 'string' then
    short, long = split_flat(to_inlines(item))
  elseif kind == 'table' and item.acronym then
    short, long = to_inlines(item.acronym), to_inlines(item.phrase)
    key = item.key or item.identifier
    shortpl = to_inlines(item['acronym-plural'])
    longpl = to_inlines(item['phrase-plural'])
  elseif kind == 'table' then
    local name, value = next(item)
    if name and next(item, name) == nil then
      short, long = pandoc.Inlines(name), to_inlines(value)
    end
  end
  if not (short and long and #short > 0 and #long > 0) then return nil end
  key = key and stringify(key) or stringify(short):gsub('%s', '')
  return { key = key, short = short, long = long, shortpl = shortpl, longpl = longpl }
end

local function read_entries(meta)
  local list = pandoc.List {}
  if not meta.acronyms then return list end
  if ptype(meta.acronyms) ~= 'List' then
    warn('"acronyms" must be a list')
    return list
  end
  for i, item in ipairs(meta.acronyms) do
    local e = read_entry(item)
    if not e then
      warn(('entry %d in "acronyms" is not understood, ignored'):format(i))
    elseif entries[e.key] then
      warn(('"%s" is defined twice, first definition wins'):format(e.key))
    else
      entries[e.key] = e
      list:insert(e)
    end
  end
  return list
end

------------------------------------------------------------------------
-- Replacing (+KEY)
------------------------------------------------------------------------

local function upper_first(inlines)
  local out = pandoc.Inlines(inlines):clone()
  local first = out[1]
  if first and first.t == 'Str' then
    out[1] = pandoc.Str(pandoc.text.upper(pandoc.text.sub(first.text, 1, 1))
      .. pandoc.text.sub(first.text, 2))
  elseif first and first.content then
    first = first:clone()
    first.content = upper_first(first.content)
    out[1] = first
  end
  return out
end

local function latex_command(mode, plural, key)
  local name
  if mode.expand then
    name = plural and 'glspl' or 'gls'
  else
    name = plural and 'glsentryplural' or 'glsentryname'
  end
  if mode.upper then name = 'G' .. name:sub(2) end
  return pandoc.Inlines { pandoc.RawInline('latex', ('\\%s{%s}'):format(name, key)) }
end

local function escape_attribute(s)
  return (s:gsub('[&<>"]', { ['&'] = '&amp;', ['<'] = '&lt;', ['>'] = '&gt;', ['"'] = '&quot;' }))
end

local function short_form(entry, inlines)
  if not HTML[FORMAT] then return inlines end
  local title = escape_attribute(stringify(entry.long))
  local out = pandoc.Inlines { pandoc.RawInline('html', '<abbr title="' .. title .. '">') }
  out:extend(inlines)
  out:insert(pandoc.RawInline('html', '</abbr>'))
  return out
end

-- Same result as \gls & co. with the acronym style long-short
local function text_form(mode, plural, entry)
  local short = plural and (entry.shortpl or with_s(entry.short)) or entry.short
  if not mode.expand or used[entry.key] then
    return short_form(entry, mode.upper and upper_first(short) or short)
  end
  used[entry.key] = true
  local long = plural and (entry.longpl or with_s(entry.long)) or entry.long
  local out = pandoc.Inlines(mode.upper and upper_first(long) or long):clone()
  out:extend { pandoc.Space(), pandoc.Str '(' }
  out:extend(short_form(entry, short))
  out:insert(pandoc.Str ')')
  return out
end

local function Str(el)
  local text, out, pos = el.text, pandoc.Inlines {}, 1
  for from, marker, plural, key, to in text:gmatch(TOKEN) do
    local mode, entry = MODES[marker], entries[key]
    if mode and entry then
      if from > pos then out:insert(pandoc.Str(text:sub(pos, from - 1))) end
      local render = LATEX[FORMAT] and latex_command or text_form
      out:extend(render(mode, plural == '^', LATEX[FORMAT] and key or entry))
      pos = to
    elseif mode and not key:match '^%d+$' and not warned[key] then
      -- numbers such as (-1) or (+49) are ordinary text
      warned[key] = true
      warn(('"%s" is not defined, left unchanged'):format(text:sub(from, to - 1)))
    end
  end
  if pos == 1 then return nil end
  if pos <= #text then out:insert(pandoc.Str(text:sub(pos))) end
  return out
end

------------------------------------------------------------------------
-- Document
------------------------------------------------------------------------

local function walk_meta(value)
  local kind = ptype(value)
  if kind == 'Inlines' or kind == 'Blocks' then
    return value:walk { Str = Str }
  elseif kind == 'List' or kind == 'table' then
    for k, v in pairs(value) do value[k] = walk_meta(v) end
  end
  return value
end

local function to_latex(inlines)
  return (pandoc.write(pandoc.Pandoc { pandoc.Plain(inlines) }, 'latex'):gsub('%s+$', ''))
end

local function latex_preamble(meta, list)
  local options = pandoc.List { 'acronym', 'nomain', 'nonumberlist' }
  local extra = meta['acronyms-options']
  if ptype(extra) == 'List' then
    for _, o in ipairs(extra) do options:insert(stringify(o)) end
  elseif extra then
    options:insert(stringify(extra))
  end
  local lines = pandoc.List {
    '\\usepackage{hyperref} % has to be loaded before glossaries',
    '\\usepackage[' .. table.concat(options, ',') .. ']{glossaries}',
    '\\makenoidxglossaries',
  }
  if meta['acronyms-style'] then
    lines:insert('\\setacronymstyle{' .. stringify(meta['acronyms-style']) .. '}')
  end
  for _, e in ipairs(list) do
    local plurals = pandoc.List {}
    if e.shortpl then plurals:insert('shortplural={' .. to_latex(e.shortpl) .. '}') end
    if e.longpl then plurals:insert('longplural={' .. to_latex(e.longpl) .. '}') end
    lines:insert(('\\newacronym%s{%s}{%s}{%s}'):format(
      #plurals > 0 and '[' .. table.concat(plurals, ',') .. ']' or '',
      e.key, to_latex(e.short), to_latex(e.long)))
  end
  return pandoc.RawBlock('latex', table.concat(lines, '\n'))
end

local function add_header_include(meta, block)
  local current = meta['header-includes']
  local list = pandoc.List {}
  if ptype(current) == 'List' then
    list:extend(current)
  elseif current ~= nil then
    list:insert(current)
  end
  list:insert(pandoc.Blocks { block })
  meta['header-includes'] = list
end

function Pandoc(doc)
  local meta = doc.meta
  local list = read_entries(meta)
  if #list == 0 then return nil end

  for name, value in pairs(meta) do
    if name ~= 'acronyms' and name ~= 'header-includes' then
      used = {}
      meta[name] = walk_meta(value)
    end
  end

  -- the body starts afresh, whatever title or abstract have used
  used = {}
  doc.blocks = doc.blocks:walk { Str = Str }

  -- uniform entries, so that templates can use $for(acronyms)$
  meta.acronyms = list:map(function(e)
    return {
      key = e.key, acronym = e.short, phrase = e.long,
      ['acronym-plural'] = e.shortpl, ['phrase-plural'] = e.longpl,
    }
  end)

  if LATEX[FORMAT] and meta['acronyms-definitions'] ~= false then
    add_header_include(meta, latex_preamble(meta, list))
    -- the table of contents may already have used acronyms from headings
    doc.blocks:insert(1, pandoc.RawBlock('latex', '\\glsresetall'))
  end

  doc.meta = meta
  return doc
end

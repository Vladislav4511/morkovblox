# Мост между настоящим Python (Pyodide в отдельном воркере) и игрой.
# Этот файл не знает про браузер: наружу он говорит через _send(строка JSON), внутрь получает on_msg(строка JSON).
# Так его можно проверять и в обычном Python.
import ast, asyncio, builtins, inspect, json, math, random, traceback

_send = None  # воркер подставляет функцию, которая отправляет строку в игру
_ALLOWED = {'math', 'random', 'string', 'itertools', 'functools', 'collections', 're', 'json', 'copy', 'heapq', 'bisect',
            'statistics', 'enum', 'dataclasses', 'typing', 'operator', 'textwrap', 'fractions', 'decimal', 'datetime', 'cmath'}
_BAD_BUILTINS = {'open', 'exec', 'eval', 'compile', 'input', 'breakpoint', 'help', 'exit', 'quit', 'copyright', 'credits', 'license'}


def out(**m):
    _send(json.dumps(m, ensure_ascii=False))


class GameError(Exception):
    pass


# ---------------------------------------------------------------- перевод кода: у функций появляется async, у вызовов await
async def _aw(x):
    if inspect.isawaitable(x):
        return await x
    return x


_ticks = 0


async def _yield():
    global _ticks
    _ticks += 1
    if _ticks % 200 == 0:
        await asyncio.sleep(0)


def _n(name, ctx=ast.Load()):
    return ast.Name(id=name, ctx=ctx)


class _Tr(ast.NodeTransformer):
    """wait(1) пишется как обычный вызов. Мы сами превращаем его в await, чтобы игрок не думал про async."""

    def __init__(self):
        self.can = True  # можно ли здесь вставлять await

    def _scope(self, node, can):
        old, self.can = self.can, can
        try:
            self.generic_visit(node)
        finally:
            self.can = old
        return node

    def visit_FunctionDef(self, node):
        dunder = node.name.startswith('__') and node.name.endswith('__')
        node.decorator_list = [self.visit(d) for d in node.decorator_list]
        if dunder:  # __init__ и другие не могут быть async
            self._scope(node, False)
            return node
        node.args = self.visit(node.args)
        new = ast.AsyncFunctionDef(name=node.name, args=node.args, body=node.body, decorator_list=node.decorator_list,
                                   returns=node.returns, type_comment=None)
        if hasattr(node, 'type_params'):
            new.type_params = node.type_params
        ast.copy_location(new, node)
        old, self.can = self.can, True
        try:
            new.body = [self.visit(s) for s in new.body]
        finally:
            self.can = old
        return new

    def visit_AsyncFunctionDef(self, node):
        return self._scope(node, True)

    def visit_ClassDef(self, node):
        return self._scope(node, False)

    def visit_Lambda(self, node):
        return self._scope(node, False)

    def visit_GeneratorExp(self, node):
        return self._scope(node, False)

    def _loop(self, node):
        self.generic_visit(node)
        if self.can:
            tick = ast.Expr(ast.Await(ast.Call(_n('_gw_yield'), [], [])))
            ast.copy_location(tick, node)
            ast.fix_missing_locations(tick)
            node.body.insert(0, tick)
        return node

    visit_While = _loop
    visit_For = _loop

    def visit_Call(self, node):
        self.generic_visit(node)
        if not self.can:
            return node
        new = ast.Await(ast.Call(_n('_gw_aw'), [node], []))
        ast.copy_location(new, node)
        ast.fix_missing_locations(new)
        return new


def transform(code, fname):
    tree = ast.parse(code, fname)
    tree = _Tr().visit(tree)
    ast.fix_missing_locations(tree)
    return compile(tree, fname, 'exec', flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT)


def check(code):
    """None, если код в порядке, иначе (строка, текст)."""
    try:
        transform(code, '<код>')
        return None
    except SyntaxError as e:
        return (e.lineno or 0, _ru_syntax(e))
    except Exception as e:  # noqa
        return (0, str(e))


def _ru_syntax(e):
    m = e.msg or 'ошибка'
    if isinstance(e, IndentationError):
        return 'Неправильный отступ'
    if 'was never closed' in m:
        return 'Не закрыта скобка'
    if 'expected ' in m and ':' in m:
        return 'Не хватает «:» в конце строки'
    if 'invalid syntax' in m:
        return 'Так писать нельзя (проверь скобки, кавычки и «:»)'
    if 'unterminated string' in m:
        return 'Не закрыта кавычка'
    return m


def _ru_error(e):
    t = type(e).__name__
    s = str(e)
    if isinstance(e, NameError):
        n = getattr(e, 'name', None) or s.split("'")[1] if "'" in s else ''
        return f'Имя «{n}» не определено (опечатка или не создано)'
    if isinstance(e, ZeroDivisionError):
        return 'Делить на ноль нельзя'
    if isinstance(e, IndexError):
        return 'Такого номера нет в списке'
    if isinstance(e, KeyError):
        return f'Нет ключа {s}'
    if isinstance(e, GameError):
        return s
    if isinstance(e, AttributeError):
        return s
    return f'{t}: {s}'


# ---------------------------------------------------------------- состояние мира (копия, которую присылает игра)
W = {'me': {'id': 0, 'x': 0.0, 'y': 0.0, 'z': 0.0, 'score': 0, 'speed': 6.0, 'name': ''}, 'others': {}, 'npcs': [], 'blocks': [], 'time': 0.0}
_futs = {}
_fid = 0
_tasks = set()
_scripts = []  # {'kind','idx','label','ns','fname'}
_labels = {}
_remote = {}
players = []  # живой список всех игроков


def _num(v, what='число'):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v or abs(v) == float('inf'):
        raise GameError(f'Нужно {what}')
    return float(v)


def _future():
    global _fid
    _fid += 1
    f = asyncio.get_event_loop().create_future()
    _futs[_fid] = f
    return _fid, f


def _pos(o):
    try:
        return o.x, o.y, o.z
    except AttributeError:
        raise GameError('Нужен объект с позицией: player, self, get_npc(...), get_block(...), player2…')


def _dist(a, b):
    p, q = _pos(a), _pos(b)
    return math.hypot(p[0] - q[0], p[2] - q[2])


def _touch(a, b):
    p, q = _pos(a), _pos(b)
    return math.hypot(p[0] - q[0], p[2] - q[2]) < 1.2 and abs(p[1] - q[1]) < 2


def _target(o):
    if isinstance(o, Player):
        return {'k': 'p'}
    if isinstance(o, Remote):
        return {'k': 'r', 'id': o._id}
    if isinstance(o, Npc):
        return {'k': 'n', 'i': o._i}
    if isinstance(o, Block):
        return {'k': 'b', 'i': o._i}
    if isinstance(o, Slot):
        return _target(o._get())
    raise GameError('Цель должна быть игроком, персонажем или блоком')


class _Api:
    _R = ()  # какие поля можно читать
    _Wr = ()  # какие поля можно менять
    _what = 'объект'

    def __getattr__(self, k):
        raise AttributeError(f'У объекта «{self._what}» нет «{k}»')

    def __setattr__(self, k, v):
        if k.startswith('_'):
            object.__setattr__(self, k, v)
            return
        if k not in self._Wr:
            raise AttributeError(f'«{k}» у объекта «{self._what}» нельзя поменять')
        self._set(k, v)

    def distance_to(self, o):
        return _dist(self, o)

    def touching(self, o):
        return _touch(self, o)

    def __repr__(self):
        return f'<{self._what}>'


class Player(_Api):
    _what = 'player'
    _Wr = ('x', 'y', 'z', 'score', 'speed', 'health', 'jump_power', 'gravity')

    def _g(self):
        return W['me']

    def __getattr__(self, k):
        d = W['me']
        if k in ('x', 'y', 'z', 'score', 'speed', 'name', 'health', 'jump_power', 'gravity'):
            return d[k]
        raise AttributeError(f'У объекта «player» нет «{k}»')

    def _set(self, k, v):
        v = _num(v)
        object.__setattr__(self, '_hp', W['me']['health'])
        W['me'][k] = v
        if k in ('x', 'y', 'z'):
            out(t='cmd', c='teleport', a=[W['me']['x'], W['me']['y'], W['me']['z']])
        elif k == 'score':
            out(t='cmd', c='set_score', a=[v])
        elif k == 'health':
            W['me'][k] = max(0.0, min(100.0, v))
            out(t='cmd', c='damage', a=[self._hp - W['me'][k]])
        elif k in ('jump_power', 'gravity'):
            out(t='cmd', c=k, a=[v])
        else:
            out(t='cmd', c='speed', a=[v])

    def teleport(self, x, y, z):
        W['me'].update(x=_num(x), y=_num(y), z=_num(z))
        out(t='cmd', c='teleport', a=[x, y, z])

    def kill(self):
        W['me']['health'] = 100.0
        out(t='cmd', c='kill', a=[])

    def damage(self, n=10):
        n = _num(n)
        left = W['me']['health'] - n
        W['me']['health'] = 100.0 if left <= 0 else min(100.0, left)
        out(t='cmd', c='damage', a=[n])

    def heal(self, n=100):
        self.damage(-_num(n))

    def launch(self, v=14):
        out(t='cmd', c='launch', a=[_num(v)])

    def say(self, text):
        out(t='cmd', c='say', a=[str(text)])


class Remote(_Api):
    _what = 'игрок'
    _Wr = ('score', 'speed', 'jump_power', 'gravity')

    def __init__(self, i):
        object.__setattr__(self, '_id', i)

    def _d(self):
        d = W['others'].get(self._id)
        if d is None:
            raise GameError('Этот игрок уже вышел из игры')
        return d

    def __getattr__(self, k):
        if k in ('x', 'y', 'z', 'name'):
            return self._d()[k]
        if k in ('score', 'speed', 'health', 'jump_power', 'gravity'):
            return {'score': 0, 'speed': 6, 'health': 100, 'jump_power': 8.5, 'gravity': 24}[k]
        raise AttributeError(f'У объекта «игрок» нет «{k}»')

    def _set(self, k, v):
        self._d()
        out(t='cmd', c='remote', a=[self._id, 'jump' if k == 'jump_power' else k, _num(v)])

    def _do(self, c, *a):
        self._d()
        out(t='cmd', c='remote', a=[self._id, c, *a])

    def teleport(self, x, y, z):
        self._do('teleport', _num(x), _num(y), _num(z))

    def kill(self):
        self._do('kill')

    def launch(self, v=14):
        self._do('launch', _num(v))

    def damage(self, n=10):
        self._do('damage', _num(n))

    def heal(self, n=100):
        self._do('heal', _num(n))

    def say(self, text):
        self._do('say', str(text))


class Npc(_Api):
    _what = 'персонаж'
    _Wr = ('x', 'y', 'z', 'name')

    def __init__(self, i):
        object.__setattr__(self, '_i', i)

    def _d(self):
        return W['npcs'][self._i]

    def __getattr__(self, k):
        if k in ('x', 'y', 'z', 'name'):
            return self._d()[k]
        raise AttributeError(f'У персонажа нет «{k}»')

    def _set(self, k, v):
        if k == 'name':
            v = str(v)[:16]
        else:
            v = _num(v)
        self._d()[k] = v
        out(t='cmd', c='npc_set', a=[self._i, k, v])

    def _go(self, mode, t, speed):
        out(t='cmd', c='npc_mode', a=[self._i, mode, _target(t), _num(speed)])

    def follow(self, target, speed=3):
        self._go('follow', target, speed)

    def flee(self, target, speed=3):
        self._go('flee', target, speed)

    def wander(self, radius=6, speed=1.6):
        out(t='cmd', c='npc_mode', a=[self._i, 'wander', {'r': _num(radius)}, _num(speed)])

    def stop(self):
        out(t='cmd', c='npc_mode', a=[self._i, 'stop', None, 0])

    def move_to(self, x, z, speed=3):
        fid, f = _future()
        out(t='cmd', c='npc_goto', a=[self._i, _num(x), _num(z), _num(speed)], fid=fid)
        return f

    def look_at(self, target):
        out(t='cmd', c='npc_look', a=[self._i, _target(target)])

    def jump(self):
        out(t='cmd', c='npc_jump', a=[self._i])

    def say(self, text):
        out(t='cmd', c='npc_say', a=[self._i, str(text)])


class Block(_Api):
    _what = 'блок'
    _Wr = ('x', 'y', 'z', 'color', 'visible', 'width', 'height', 'length', 'solid', 'name', 'material', 'transparency', 'anchored')
    _MAP = {'color': 'c', 'visible': 'vis', 'width': 'sx', 'height': 'sy', 'length': 'sz'}

    def __init__(self, i):
        object.__setattr__(self, '_i', i)

    def _d(self):
        return W['blocks'][self._i]

    def __getattr__(self, k):
        if k in self._Wr:
            return self._d()[self._MAP.get(k, k)]
        raise AttributeError(f'У блока нет «{k}»')

    def _set(self, k, v):
        if k == 'color':
            if not (isinstance(v, str) and len(v) == 7 and v[0] == '#'):
                raise GameError('Цвет должен быть вида "#ff0000"')
        elif k in ('visible', 'solid', 'anchored'):
            v = bool(v)
        elif k == 'material':
            if v not in _MATS:
                raise GameError('Материалы: ' + ', '.join(_MATS))
        elif k == 'transparency':
            v = max(0.0, min(1.0, _num(v)))
        elif k == 'name':
            v = str(v)[:24]
        else:
            v = _num(v)
        self._d()[self._MAP.get(k, k)] = v
        out(t='cmd', c='block_set', a=[self._i, k, v])

    def destroy(self):
        self._d()['vis'] = False
        out(t='cmd', c='block_destroy', a=[self._i])

    def hide(self):
        self._set('visible', False)

    def show(self):
        self._set('visible', True)

    def move_to(self, x, y, z, speed=3):
        fid, f = _future()
        out(t='cmd', c='block_move', a=[self._i, _num(x), _num(y), _num(z), _num(speed)], fid=fid)
        return f


class Slot(_Api):
    """player2, player3…: N-й по порядку входа игрок. Кто это, выясняется в момент обращения."""

    def __init__(self, n):
        object.__setattr__(self, '_n', n)

    def _get(self):
        if self._n >= len(players):
            raise GameError(f'Игрока №{self._n + 1} сейчас нет в игре')
        return players[self._n]

    def __getattr__(self, k):
        if k.startswith('_'):
            raise AttributeError(k)
        return getattr(self._get(), k)

    def __setattr__(self, k, v):
        if k.startswith('_'):
            object.__setattr__(self, k, v)
        else:
            setattr(self._get(), k, v)

    def teleport(self, *a):
        return self._get().teleport(*a)

    def kill(self):
        return self._get().kill()

    def launch(self, *a):
        return self._get().launch(*a)

    def say(self, t):
        return self._get().say(t)


_MATS = ('plastic', 'neon', 'wood', 'brick', 'grass', 'metal', 'glass', 'stone')
player = Player()
_blocks = []
_npcs = []


async def wait(s=None):
    fid, f = _future()
    out(t='cmd', c='wait', a=[0 if s is None else _num(s)], fid=fid)
    await f


def say(t):
    out(t='cmd', c='say', a=[str(t)])


_SOUNDS = set()


def play(name):
    if name not in _SOUNDS:
        raise GameError(f'Нет звука «{name}». Список звуков смотри во вкладке «Игра»')
    out(t='cmd', c='play', a=[name])


def add_score(n=1):
    W['me']['score'] += _num(n)
    out(t='cmd', c='add_score', a=[n])


def set_score(n):
    W['me']['score'] = _num(n)
    out(t='cmd', c='set_score', a=[n])


def win(text='Победа!'):
    out(t='cmd', c='win', a=[str(text)])


def kill():
    player.kill()


def ui(n, text):
    out(t='cmd', c='ui', a=[int(_num(n)), str(text)])


def get_block(n):
    if isinstance(n, str):
        for i, d in enumerate(W['blocks']):
            if d['name'] == n:
                return _blocks[i]
        raise GameError(f'Нет блока «{n}»')
    n = int(_num(n))
    if not 1 <= n <= len(_blocks):
        raise GameError(f'Нет блока с номером {n}')
    return _blocks[n - 1]


def get_blocks(name):
    return [_blocks[i] for i, d in enumerate(W['blocks']) if d['name'] == name or d['g'] == name]


_TYPES = set()


def _color(v):
    if not (isinstance(v, str) and len(v) == 7 and v[0] == '#' and all(c in '0123456789abcdefABCDEF' for c in v[1:])):
        raise GameError('Цвет должен быть вида "#ff0000"')
    return v


def create_block(kind, x, y, z, color=None):
    if kind not in _TYPES:
        raise GameError('Такого блока нет. Есть: ' + ', '.join(sorted(_TYPES)))
    if len(_blocks) >= 600:
        raise GameError('Блоков уже слишком много')
    if color is not None:
        _color(color)
    x, y, z = max(-100, min(100, _num(x))), max(-5, min(100, _num(y))), max(-100, min(100, _num(z)))
    out(t='cmd', c='block_new', a=[kind, x, y, z, color])
    # размеры и свойства берём как у обычного блока этого вида
    sx, sy, sz, c, solid = _SIZES[kind]
    W['blocks'].append(dict(x=x, y=y, z=z, sx=sx, sy=sy, sz=sz, c=color or c, vis=True, solid=solid, name='', g='', material='plastic', transparency=0, anchored=True))
    _blocks.append(Block(len(_blocks)))
    return _blocks[-1]


_SIZES = {}


def set_sky(color):
    out(t='cmd', c='sky', a=[_color(color)])


def set_light(kind):
    if kind not in ('day', 'evening', 'night'):
        raise GameError('Свет бывает: day, evening, night')
    out(t='cmd', c='light', a=[kind])


def get_npc(k):
    if isinstance(k, str):
        for i, d in enumerate(W['npcs']):
            if d['name'] == k:
                return _npcs[i]
        raise GameError(f'Нет персонажа «{k}»')
    k = int(_num(k))
    if not 1 <= k <= len(_npcs):
        raise GameError(f'Нет персонажа с номером {k}')
    return _npcs[k - 1]


def game_time():
    return W['time']


def _print(*a, **kw):
    out(t='cmd', c='print', a=[' '.join(str(x) for x in a)[:200]])


def _safe_import(name, globals=None, locals=None, fromlist=(), level=0):
    if level or name.split('.')[0] not in _ALLOWED:
        raise ImportError(f'Модуль «{name}» здесь нельзя подключить')
    return __import__(name, globals, locals, fromlist, level)


def _builtins():
    b = {k: v for k, v in vars(builtins).items() if k not in _BAD_BUILTINS}
    b['__import__'] = _safe_import
    b['print'] = _print
    return b


_BUILTINS = None


def _env(kind, idx):
    global _BUILTINS
    if _BUILTINS is None:
        _BUILTINS = _builtins()
    env = {'__builtins__': _BUILTINS, '__name__': 'game', '_gw_aw': _aw, '_gw_yield': _yield, 'player': player, 'players': players,
           'wait': wait, 'say': say, 'play': play, 'add_score': add_score, 'set_score': set_score, 'win': win, 'kill': kill, 'ui': ui,
           'get_block': get_block, 'get_npc': get_npc, 'get_blocks': get_blocks, 'create_block': create_block, 'set_sky': set_sky, 'set_light': set_light, 'time': game_time, 'math': math, 'random': random, 'print': _print, 'self': None}
    for i in range(20):
        env['player%d' % (i + 1)] = Slot(i)
    if kind == 'block':
        env['self'] = _blocks[idx]
    elif kind == 'npc':
        env['self'] = _npcs[idx]
    return env


def _report_error(label, fname, e):
    line = 0
    tb = e.__traceback__
    while tb:
        if tb.tb_frame.f_code.co_filename == fname:
            line = tb.tb_lineno
        tb = tb.tb_next
    if isinstance(e, SyntaxError):
        line, msg = e.lineno or 0, _ru_syntax(e)
    else:
        msg = _ru_error(e)
    out(t='err', label=label, line=line, msg=msg)


async def _run(sc, source=None):
    try:
        r = eval(sc['co'], sc['ns'])
        if inspect.iscoroutine(r):
            await r
    except asyncio.CancelledError:
        raise
    except BaseException as e:  # noqa
        _report_error(sc['label'], sc['fname'], e)
    finally:
        _report()


def _spawn(coro):
    t = asyncio.ensure_future(coro)
    _tasks.add(t)
    t.add_done_callback(_tasks.discard)
    return t


def _report():
    lst = []
    for sc in _scripts:
        if sc['kind'] in ('block', 'npc'):
            ns = sc['ns']
            lst.append([sc['kind'], sc['idx'], [h for h in ('on_touch', 'on_press') if callable(ns.get(h))]])
    out(t='handlers', a=lst)


def _call_handler(sc, name):
    f = sc['ns'].get(name)
    if not callable(f):
        return

    async def go():
        try:
            r = f()
            if inspect.isawaitable(r):
                await r
        except asyncio.CancelledError:
            raise
        except BaseException as e:  # noqa
            _report_error(sc['label'], sc['fname'], e)
    _spawn(go())


def _load(m):
    global _blocks, _npcs, _SOUNDS, _TYPES, _SIZES
    stop()
    _SOUNDS = set(m.get('sounds', []))
    _SIZES = m.get('sizes', {})
    _TYPES = set(_SIZES)
    me = m['me']
    W['me'] = dict(id=me['id'], x=me['x'], y=me['y'], z=me['z'], score=0, speed=me.get('speed', 6.0), name=me.get('name', ''), health=100.0, jump_power=8.5, gravity=24.0)
    W['npcs'] = [dict(x=n['x'], y=n['y'], z=n['z'], name=n['name']) for n in m['npcs']]
    W['blocks'] = [dict(x=b[0], y=b[1], z=b[2], sx=b[3], sy=b[4], sz=b[5], c=b[6], vis=b[7], solid=b[8], name=b[9], g=b[10], material=b[11], transparency=b[12], anchored=b[13]) for b in m['blocks']]
    W['time'] = 0.0
    _blocks = [Block(i) for i in range(len(W['blocks']))]
    _npcs = [Npc(i) for i in range(len(W['npcs']))]
    players.clear()
    players.append(player)
    for s in m['scripts']:
        kind, idx, label, code = s['kind'], s['idx'], s['label'], s['code']
        fname = f'<{kind}{idx}>'
        sc = {'kind': kind, 'idx': idx, 'label': label, 'fname': fname, 'ns': None, 'co': None, 'code': code}
        try:
            sc['co'] = transform(code, fname)
        except BaseException as e:  # noqa
            _report_error(label, fname, e)
            continue
        sc['ns'] = _env(kind, idx)
        _scripts.append(sc)
        if kind != 'ui':
            _spawn(_run(sc))
    for d in (0.3, 1.5, 4):
        asyncio.get_event_loop().call_later(d, _report)


def _state(m):
    me = m['me']
    W['me'].update(id=me.get('id', W['me']['id']), x=me['x'], y=me['y'], z=me['z'], score=me['score'], speed=me['speed'])
    for k in ('health', 'jump_power', 'gravity'):
        if k in me:
            W['me'][k] = me[k]
    W['time'] = m['time']
    for i, n in enumerate(m['npcs']):
        if i < len(W['npcs']):
            W['npcs'][i].update(x=n[0], y=n[1], z=n[2])
    for b in m.get('bl', []):
        d = W['blocks'][b[0]]
        d['x'], d['y'], d['z'] = b[1], b[2], b[3]
    others = {}
    for p in m['players']:
        others[p['id']] = dict(x=p['x'], y=p['y'], z=p['z'], name=p['name'])
    W['others'] = others
    allp = sorted([W['me']['id']] + list(others), key=lambda x: x)
    cur = []
    for i in allp:
        if i == W['me']['id']:
            cur.append(player)
        else:
            if i not in _remote:
                _remote[i] = Remote(i)
            cur.append(_remote[i])
    players[:] = cur


def stop():
    for t in list(_tasks):
        t.cancel()
    _tasks.clear()
    _futs.clear()
    _scripts.clear()
    _remote.clear()


def on_msg(s):
    m = json.loads(s)
    t = m['t']
    if t == 'state':
        _state(m)
    elif t == 'done':
        f = _futs.pop(m['id'], None)
        if f and not f.done():
            f.set_result(None)
    elif t == 'ev':
        for sc in _scripts:
            if sc['kind'] == m['kind'] and sc['idx'] == m['idx']:
                _call_handler(sc, m['name'])
    elif t == 'ui':
        for sc in _scripts:
            if sc['kind'] == 'ui' and sc['idx'] == m['idx']:
                sc2 = dict(sc, ns=_env('ui', m['idx']))
                _spawn(_run(sc2))
    elif t == 'load':
        _load(m)
    elif t == 'stop':
        stop()
    elif t == 'ping':
        out(t='pong')
    elif t == 'check':
        r = check(m['code'])
        out(t='check', id=m['id'], ok=r is None, line=r[0] if r else 0, msg=r[1] if r else '')

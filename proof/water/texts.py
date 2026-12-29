"""texts.py <a folder with alone/, apart/, inside/ and whole/, each a copy of the shaders> <the shaders of now>: makes each what its name says (run.sh)."""
import sys
BIG = ('static float4 shown_light(', 'static float3 toned(')
def change(name, how):
    path = f'{sys.argv[1]}/{name}/glow.msl'
    text = open(path).read()
    new = how(text)
    assert new != text, name
    open(path, 'w').write(new)
    print(f'TEXT {name}: {len(text)} letters, now {len(new)}')
def without_the_second_caller(text):
    start = text.index('// Never drawn, and not to be taken out')
    return text[:start] + text[text.index('}\n', start) + 2:]
def with_a_word(word):
    def how(text):
        for one in BIG:
            assert text.count(one) == 1
            text = text.replace(one, f'__attribute__(({word})) {one}')
        return text
    return how
change('alone', without_the_second_caller)
change('apart', lambda text: with_a_word('noinline')(without_the_second_caller(text)))
change('inside', with_a_word('always_inline'))
DAY, MARKS = '// The light by day: water ---', '// The marks ---'
def with_the_water(old):
    new = open(sys.argv[2] + '/glow.msl').read()
    struct = new[new.index('struct GlowWater {'):new.index('// Where each light is')]
    line = ' * laid_flat(own[id], few);\n    float across'
    assert old.count(line) == 1 and old.count('// Where each light is') == 1
    old = old.replace(line, ';\n    float across').replace('// Where each light is', struct + '// Where each light is')
    return old[:old.index('fragment float4 glow_day_fragment(')] + new[new.index(DAY):new.index(MARKS)] + old[old.index(MARKS):]
change('whole', with_the_water)

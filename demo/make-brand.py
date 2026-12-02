# Makes the CurtainDesk logo and icons (blue). Run: python3 demo/make-brand.py
from PIL import Image, ImageDraw, ImageFont
BLUE=(1,118,211); INK=(28,28,30); F="/System/Library/Fonts/Avenir Next.ttc"
def font(sz):
    f=ImageFont.truetype(F,sz)
    try: f.set_variation_by_name("Bold")
    except Exception:
        try: f=ImageFont.truetype(F,sz,index=1)
        except Exception: pass
    return f
def mark(d,x,y,s,fg=(255,255,255),bg=BLUE):
    d.rounded_rectangle([x,y,x+s,y+s],radius=s*0.24,fill=bg)
    # curtain: a rod across the top and two drapes gathered at the sides
    rod=y+s*0.22; d.rounded_rectangle([x+s*0.14,rod,x+s*0.86,rod+s*0.06],radius=s*0.03,fill=fg)
    top=rod+s*0.06; bot=y+s*0.8; tie=y+s*0.56
    d.polygon([(x+s*0.2,top),(x+s*0.47,top),(x+s*0.3,tie),(x+s*0.36,bot),(x+s*0.2,bot)],fill=fg)
    d.polygon([(x+s*0.8,top),(x+s*0.53,top),(x+s*0.7,tie),(x+s*0.64,bot),(x+s*0.8,bot)],fill=fg)
# logo
S=4; W,H=1120,252
im=Image.new("RGBA",(W*S,H*S),(0,0,0,0)); d=ImageDraw.Draw(im)
mark(d,0,26*S,200*S)
d.text((240*S,126*S),"CurtainDesk",font=font(138*S),fill=INK,anchor="lm")
im.resize((W,H),Image.LANCZOS).save("public/logo.png")
# app icons
def icon(n):
    im=Image.new("RGBA",(n*4,n*4),BLUE+(255,)); d=ImageDraw.Draw(im)
    mark(d,n*4*0.2,n*4*0.2,n*4*0.6,fg=BLUE,bg=(255,255,255))
    return im.resize((n,n),Image.LANCZOS)
for n,p in [(512,"public/icon-512.png"),(192,"public/icon-192.png"),(512,"src/app/icon.png"),(180,"src/app/apple-icon.png")]: icon(n).save(p)
# social preview
im=Image.new("RGBA",(2400,1260),BLUE+(255,)); d=ImageDraw.Draw(im)
mark(d,300,430,400,fg=BLUE,bg=(255,255,255))
d.text((780,540),"CurtainDesk",font=font(220),fill=(255,255,255),anchor="lm")
d.text((780,760),"Estimates and bills for curtain shops",font=font(90),fill=(220,238,252),anchor="lm")
im.resize((1200,630),Image.LANCZOS).save("public/og.png")

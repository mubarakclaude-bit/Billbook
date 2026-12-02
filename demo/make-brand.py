# Makes the Bill Book logo and icons (blue). Run: python3 demo/make-brand.py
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
    # open book: two pages
    m=s*0.2; top=y+s*0.3; bot=y+s*0.72; mid=x+s/2
    d.polygon([(x+m,top),(mid-s*0.03,top+s*0.07),(mid-s*0.03,bot),(x+m,bot-s*0.07)],fill=fg)
    d.polygon([(x+s-m,top),(mid+s*0.03,top+s*0.07),(mid+s*0.03,bot),(x+s-m,bot-s*0.07)],fill=fg)
# logo
S=4; W,H=1120,252
im=Image.new("RGBA",(W*S,H*S),(0,0,0,0)); d=ImageDraw.Draw(im)
mark(d,0,26*S,200*S)
d.text((240*S,126*S),"Bill Book",font=font(150*S),fill=INK,anchor="lm")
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
d.text((780,540),"Bill Book",font=font(260),fill=(255,255,255),anchor="lm")
d.text((780,760),"Estimates, bills and accounts",font=font(90),fill=(220,238,252),anchor="lm")
im.resize((1200,630),Image.LANCZOS).save("public/og.png")

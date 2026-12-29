"""Renders the 3D scenes behind the poster cards. Needs Python 3.13 and `pip install bpy numpy`.

    python scripts/render-scenes.py SCENE OUTPUT.png 100 40

SCENE is a key of MOOD below. The last two numbers are the size in percent and the samples.
Save the result as a JPEG in src/assets/scenes, and add its words to SCENES in src/lib/card.js.
"""
import bpy, math, random, sys, numpy as np
from mathutils import Vector
name, out, scale, samples = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
random.seed(7); np.random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene
def srgb(h):
    h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return tuple(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c)+(1,)
SKY={'day':('#4F86C6','#A9D8F2'),'dusk':('#7A5BC0','#FFC2A8'),'mint':('#1F9C94','#BDEFD8'),'pink':('#D8618F','#FFD9C2'),'indigo':('#3B4FB5','#A9C4FF')}
MOOD={'robot':'day','rocket':'indigo','laptop':'mint','toolbox':'day','lock':'dusk','chip':'indigo','easel':'pink','megaphone':'pink'}
top,bot=SKY[MOOD[name]]
def mat(c,rough=.42,emit=0,sss=.0,metal=0):
    m=bpy.data.materials.new('m'); m.use_nodes=True; b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=srgb(c); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    b.inputs['Coat Weight'].default_value=.25; b.inputs['Coat Roughness'].default_value=.25
    if sss: b.inputs['Subsurface Weight'].default_value=sss; b.inputs['Subsurface Radius'].default_value=(.3,.3,.3); b.inputs['Subsurface Scale'].default_value=.3
    if emit: b.inputs['Emission Color'].default_value=srgb(c); b.inputs['Emission Strength'].default_value=emit
    return m
ORANGE,CREAM,GOLD,WHITE,DARK=mat('#E2683C'),mat('#F6E8D2'),mat('#F5B93C',.32),mat('#FBFAF7'),mat('#1D2536',.25)
BLUE,GREEN,RED,PURPLE,TEAL=mat('#3D7BEA'),mat('#3FBF7F'),mat('#E5484D'),mat('#8B5CF6'),mat('#2BB5B0')
GLOW=mat('#7FE9FF',.3,3.0); GLOWO=mat('#FFB45C',.3,4.0)
ROOT=bpy.data.objects.new('root',None); S.collection.objects.link(ROOT)
def fin(o,m,parent=True,smooth=True):
    o.data.materials.clear(); o.data.materials.append(m)
    if smooth:
        for p in o.data.polygons: p.use_smooth=True
    if parent: o.parent=ROOT
    return o
def box(x,y,z,sx,sy,sz,m,r=.12,rot=(0,0,0),parent=True):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z),rotation=rot); o=bpy.context.object
    o.scale=(sx,sy,sz); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    b=o.modifiers.new('b','BEVEL'); b.width=min(r,min(sx,sy,sz)*.49); b.segments=8
    return fin(o,m,parent)
def ball(x,y,z,r,m,s=(1,1,1),parent=True,rot=(0,0,0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=24,radius=r,location=(x,y,z),rotation=rot); o=bpy.context.object; o.scale=s
    return fin(o,m,parent)
def cyl(x,y,z,r,h,m,rot=(0,0,0),r2=None,bev=.05,parent=True):
    if r2 is None: bpy.ops.mesh.primitive_cylinder_add(vertices=64,radius=r,depth=h,location=(x,y,z),rotation=rot)
    else: bpy.ops.mesh.primitive_cone_add(vertices=64,radius1=r,radius2=r2,depth=h,location=(x,y,z),rotation=rot)
    o=bpy.context.object; b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=6; b.limit_method='ANGLE'
    return fin(o,m,parent)
def torus(x,y,z,R,r,m,rot=(0,0,0),parent=True):
    bpy.ops.mesh.primitive_torus_add(major_segments=64,minor_segments=24,major_radius=R,minor_radius=r,location=(x,y,z),rotation=rot)
    return fin(bpy.context.object,m,parent)
def extrude(pts,depth,m,loc,rot=(math.pi/2,0,0),sc=1,bev=.07,parent=True):
    c=bpy.data.curves.new('c','CURVE'); c.dimensions='2D'; c.fill_mode='BOTH'; c.extrude=depth/2; c.bevel_depth=bev; c.bevel_resolution=6
    s=c.splines.new('POLY'); s.points.add(len(pts)-1); s.use_cyclic_u=True
    for p,q in zip(s.points,pts): p.co=(q[0]*sc,q[1]*sc,0,1)
    o=bpy.data.objects.new('e',c); S.collection.objects.link(o); o.location=loc; o.rotation_euler=rot; c.materials.append(m)
    if parent:o.parent=ROOT
    return o
def star(x,z,y=-1,s=.2,rot=0):
    pts=[((1 if i%2==0 else .58)*math.sin(i*math.pi/5),(1 if i%2==0 else .58)*math.cos(i*math.pi/5)) for i in range(10)]
    return extrude(pts,.06,GOLD,(x,y,z),(math.pi/2,rot,random.uniform(-.3,.3)),s,.06,False)
# world
W=bpy.data.worlds.new('w'); S.world=W; W.use_nodes=True; nt=W.node_tree; nt.nodes.clear(); N=nt.nodes.new; L=nt.links.new
tc=N('ShaderNodeTexCoord'); sp=N('ShaderNodeSeparateXYZ'); cr=N('ShaderNodeValToRGB'); bg=N('ShaderNodeBackground'); amb=N('ShaderNodeBackground'); mx=N('ShaderNodeMixShader'); lp=N('ShaderNodeLightPath'); ow=N('ShaderNodeOutputWorld')
cr.color_ramp.elements[0].position=.25; cr.color_ramp.elements[0].color=srgb(bot); cr.color_ramp.elements[1].position=1; cr.color_ramp.elements[1].color=srgb(top)
L(tc.outputs['Window'],sp.inputs[0]); L(sp.outputs['Y'],cr.inputs[0]); L(cr.outputs[0],bg.inputs[0])
amb.inputs[0].default_value=tuple(.5+.5*v for v in srgb(bot)[:3])+(1,); amb.inputs[1].default_value=.75
L(lp.outputs['Is Camera Ray'],mx.inputs[0]); L(amb.outputs[0],mx.inputs[1]); L(bg.outputs[0],mx.inputs[2]); L(mx.outputs[0],ow.inputs[0])
sd=bpy.data.lights.new('sun','SUN'); sd.energy=3.6; sd.angle=.12; sd.color=(1,.93,.82); so=bpy.data.objects.new('sun',sd); S.collection.objects.link(so); so.rotation_euler=(math.radians(48),math.radians(-8),math.radians(-38))
# hill
R=14; cz=-R
bpy.ops.mesh.primitive_uv_sphere_add(segments=128,ring_count=96,radius=R,location=(0,0,cz)); hill=fin(bpy.context.object,mat('#4C8A2A',.9),False)
n=150000
x=np.random.uniform(-6,6,n); y=np.random.uniform(-5.2,4,n); d2=x*x+y*y; z=np.sqrt(R*R-d2)+cz
h=np.random.uniform(.10,.24,n); a=np.random.uniform(0,2*np.pi,n); w=.011; lean=np.random.uniform(-.09,.09,(n,2))
dx,dy=np.cos(a)*w,np.sin(a)*w; V=np.empty((n,5,3)); nx,ny=x/R,y/R
V[:,0]=np.c_[x-dx,y-dy,z-.02]; V[:,1]=np.c_[x+dx,y+dy,z-.02]
mxp=np.c_[x+lean[:,0]*.4+nx*h*.5,y+lean[:,1]*.4+ny*h*.5,z+h*.55]
V[:,2]=mxp+np.c_[dx,dy,0*dx]*.8; V[:,3]=mxp-np.c_[dx,dy,0*dx]*.8; V[:,4]=np.c_[x+lean[:,0]+nx*h,y+lean[:,1]+ny*h,z+h]
i=np.arange(n)*5; F=[*np.c_[i,i+1,i+2].tolist(),*np.c_[i,i+2,i+3].tolist(),*np.c_[i+3,i+2,i+4].tolist()]
me=bpy.data.meshes.new('g'); me.from_pydata(V.reshape(-1,3).tolist(),[],F)
gm=[mat('#6FB536',.6),mat('#8CCB45',.6),mat('#559A2C',.6)]
for g in gm: me.materials.append(g)
mi=np.tile(np.random.randint(0,3,n),3).astype(np.int32); me.polygons.foreach_set('material_index',mi)
go=bpy.data.objects.new('grass',me); S.collection.objects.link(go)
def ground(x,y): return math.sqrt(R*R-x*x-y*y)+cz
# rocks, daisies
RK=mat('#8E8C99',.8); 
for (x,y,r) in [(-2.75,-2.4,.55),(-2.0,-2.9,.3),(2.75,-2.5,.62),(1.95,-2.75,.3),(-2.5,1.6,.55),(2.7,1.7,.65)]:
    o=ball(x,y,ground(x,y)+r*.25,r,RK,(1.15,1,.78),False,(0,0,random.random()*3)); t=bpy.data.textures.new('t','CLOUDS'); t.noise_scale=.9; m=o.modifiers.new('d','DISPLACE'); m.texture=t; m.strength=r*.35
YL,PT=mat('#F7B500'),mat('#FFFFFF',.6)
def daisy(x,y,s):
    z=ground(x,y)+.32; e=bpy.data.objects.new('d',None); S.collection.objects.link(e); e.location=(x,y,z); e.rotation_euler=(random.uniform(.6,1.1),0,random.uniform(-.5,.5)); e.scale=(s,)*3
    for k in range(11):
        a=k*2*math.pi/11; o=ball(math.cos(a)*.13,math.sin(a)*.13,0,.085,PT,(1,.5,.22),False,(0,0,a)); o.parent=e
    ball(0,0,.025,.07,YL,(1,1,.6),False).parent=e
for (x,y,s) in [(-1.75,-2.2,1.1),(-1.3,-2.45,.95),(-1.95,-2.75,.75),(1.55,-2.1,1.0),(1.9,-1.9,.8),(2.35,-3.1,1.2),(1.95,-3.35,1),(2.75,-3.2,.95),(-3.2,-.6,.8),(-2.9,-.9,.7),(3.1,-.4,.85),(-3.05,-3.2,.9)]: daisy(x,y,s)
# clouds
CL=mat('#FFFFFF',.95,.12)
def cloud(cx,cy,cz_,s,seed):
    rr=random.Random(seed); obs=[]
    for k in range(9):
        t=(k-4)/4; r=(1-.55*abs(t))*rr.uniform(.75,1.05)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=40,ring_count=20,radius=r*s,location=(cx+t*2.0*s,cy+rr.uniform(-.4,.4)*s,cz_+r*s*rr.uniform(.35,.75))); obs.append(bpy.context.object)
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:o.select_set(True)
    bpy.context.view_layer.objects.active=obs[0]; bpy.ops.object.join(); o=bpy.context.object
    m=o.modifiers.new('r','REMESH'); m.mode='VOXEL'; m.voxel_size=.05*s; m.use_smooth_shade=True
    m=o.modifiers.new('s','SMOOTH'); m.factor=.6; m.iterations=12; o.data.materials.append(CL)
cloud(-6.5,9,3.0,1.45,1); cloud(6.9,9.5,3.5,1.5,2); cloud(-4.6,6.5,-.2,1.5,3); cloud(4.9,6.8,-.1,1.55,4)
# heroes: stand on z=0, about 3.2 wide and 3.4 tall, front faces -y
def robot():
    box(0,0,1.0,1.75,1.15,1.35,CREAM,.4); box(0,-.56,1.02,1.0,.14,.62,DARK,.12); 
    for i,m in enumerate((GLOWO,GOLD,GREEN)): ball(-.28+i*.28,-.65,1.02,.085,m)
    cyl(0,0,1.78,.26,.25,ORANGE)
    box(0,0,2.62,2.35,1.45,1.5,ORANGE,.5); box(0,-.68,2.6,1.85,.2,1.0,DARK,.3)
    for s in(-1,1):
        ball(s*.42,-.8,2.66,.19,GLOW,(1,.4,1.25)); cyl(s*1.25,0,2.62,.34,.26,GOLD,(0,math.pi/2,0)); 
        box(s*1.18,-.1,1.12,.42,.46,1.05,ORANGE,.2,(0,-s*.35,0)); ball(s*1.42,-.18,.55,.3,GOLD); box(s*.45,-.1,.2,.68,.95,.42,ORANGE,.18)
    [ball(.17*math.cos(q),-.8,2.44+.15*math.sin(q),.038,GLOW) for q in np.linspace(math.pi*1.08,math.pi*1.92,18)]
    cyl(0,0,3.5,.06,.4,CREAM); ball(0,0,3.8,.2,GLOWO)
def rocket():
    prof=[(0,3.3),(.25,3.05),(.5,2.6),(.72,2.0),(.8,1.4),(.74,.8),(.58,.35),(0,.35)]
    def lathe(p,m):
        me=bpy.data.meshes.new('l'); k=64; v=[(r*math.cos(2*math.pi*j/k),r*math.sin(2*math.pi*j/k),z) for r,z in p for j in range(k)]
        f=[(i*k+j,(i+1)*k+j,(i+1)*k+(j+1)%k,i*k+(j+1)%k) for i in range(len(p)-1) for j in range(k)]
        me.from_pydata(v,[],f); o=bpy.data.objects.new('l',me); S.collection.objects.link(o); s=o.modifiers.new('s','SUBSURF'); s.levels=s.render_levels=2; return fin(o,m)
    lathe(prof,WHITE); lathe([(0,3.36),(.27,3.07),(.535,2.6),(.62,2.38),(.5,2.36)],ORANGE)
    torus(0,-.76,1.75,.33,.09,GOLD,(math.pi/2-.05,0,0)); ball(0,-.68,1.75,.31,GLOW,(1,.35,1))
    torus(0,0,.78,.76,.07,ORANGE)
    for a in (90,210,330):
        r=math.radians(a); o=extrude([(.0,1.1),(.55,.45),(.75,-.35),(.45,-.25),(.0,.05)],.1,ORANGE,(.62*math.cos(r),.62*math.sin(r),.45),(math.pi/2,0,r),1,.08)
    cyl(0,0,.2,.42,.35,DARK,r2=.32); ball(0,0,-.2,.36,GLOWO,(1,1,1.6))
    ROOT.rotation_euler=(0,math.radians(14),0)
    pm=mat('#FFFFFF',.95,.15)
    for k in range(26):
        a=random.uniform(0,6.28); d=random.uniform(.1,1.75); r=random.uniform(.28,.52)*(1.15-d*.25); ball(math.cos(a)*d-.15,math.sin(a)*d*.7-.2,r*.55,r,pm,parent=False)
def laptop():
    box(0,-.35,.35,3.5,2.3,.26,CREAM,.12); box(0,-.1,.49,2.95,1.15,.05,DARK,.04)
    for r in range(4):
        for c in range(11): box(-1.27+c*.254,-.5+r*.26,.54,.2,.2,.07,WHITE if (r+c)%7 else ORANGE,.03)
    box(0,-1.1,.5,.95,.55,.04,GOLD,.02)
    t=-.16; box(0,1.0,1.75,3.5,.22,2.4,CREAM,.14,(t,0,0)); box(0,.86,1.77,3.15,.08,2.05,DARK,.08,(t,0,0))
    rows=[(0,.5,ORANGE),(.6,1.2,GLOW),(0,.9,GOLD),(1.0,.7,GREEN),(.3,1.5,GLOW),(.3,.7,ORANGE),(1.1,.8,WHITE),(0,.4,GOLD)]
    for i,(o,w,m) in enumerate(rows):
        k=[0,0,1,1,2,3,3,4][i]; z=2.5-k*.36; y=.78+(z-1.77)*.16; box(-1.3+o+w/2,y,z,w,.06,.14,m,.03,(t,0,0))
def toolbox():
    box(0,0,.85,3.1,1.7,1.5,ORANGE,.22); box(0,0,1.55,3.25,1.85,.28,CREAM,.12)
    for s in(-1,1): box(s*.95,-.9,1.42,.42,.2,.62,GOLD,.1); box(s*1.45,-.0,.2,.45,1.85,.35,CREAM,.12)
    box(0,-.88,.8,1.0,.1,.6,CREAM,.1)
    # tools standing in the open box
    box(-.95,.1,2.35,.22,.22,1.5,GOLD,.1,(0,-.18,0)); box(-1.1,.1,3.05,.95,.42,.42,DARK,.12,(0,-.18,0))
    cyl(.05,.15,2.3,.09,1.5,CREAM,(0,.05,0)); torus(.1,.15,3.15,.3,.12,TEAL,(math.pi/2,0,0))
    cyl(.95,.05,2.1,.2,.9,RED,(0,.22,0)); cyl(1.12,.05,2.85,.07,.8,WHITE,(0,.22,0))
    for (x,z,r) in [(-2.0,2.6,.4),(1.95,3.2,-.3),(2.15,2.0,.35)]: box(x,-.4,z,.5,.07,.68,WHITE,.05,(.15,r,.2),False)
def lock():
    box(0,0,1.15,2.5,1.15,2.1,ORANGE,.42); box(0,-.52,1.15,1.95,.2,1.55,CREAM,.3)
    bpy.ops.mesh.primitive_torus_add(major_segments=96,minor_segments=32,major_radius=.78,minor_radius=.21,location=(0,0,2.55),rotation=(math.pi/2,0,0)); fin(bpy.context.object,GOLD)
    for s in(-1,1): cyl(s*.78,0,2.3,.21,.55,GOLD)
    ball(0,-.62,1.35,.27,DARK,(1,.3,1)); box(0,-.63,.98,.2,.14,.55,DARK,.06)
    o=torus(1.95,-.9,1.0,.32,.1,GOLD,(math.pi/2,0,0),False); cyl(1.95,-.9,.35,.09,.85,GOLD,parent=False); box(2.1,-.9,.12,.26,.13,.12,GOLD,.04,parent=False); box(2.1,-.9,.33,.2,.13,.12,GOLD,.04,parent=False)
def chip():
    box(0,0,1.75,2.7,.5,2.7,DARK,.25); box(0,-.24,1.75,2.0,.2,2.0,ORANGE,.25); box(0,-.36,1.75,1.45,.14,1.45,CREAM,.2)
    pts=[]; 
    for i in range(8):
        r=.55 if i%2==0 else .16; pts.append((r*math.sin(i*math.pi/4),r*math.cos(i*math.pi/4)))
    extrude(pts,.08,GLOWO,(0,-.47,1.75),bev=.03)
    for k in range(5):
        p=-1.0+k*.5
        for s in(-1,1): box(s*1.5,0,1.75+p,.42,.2,.2,GOLD,.06); box(p,0,1.75+s*1.5,.2,.2,.42,GOLD,.06)
def easel():
    for s in(-1,1): cyl(s*.8,.12,1.6,.09,3.4,GOLD,(0,-s*.14,0))
    cyl(0,.75,1.5,.09,3.3,GOLD,(-.32,0,0)); box(0,-.1,.95,2.7,.4,.16,GOLD,.06)
    box(0,-.12,2.15,2.95,.18,2.25,CREAM,.1); box(0,-.21,2.15,2.6,.1,1.9,mat('#8FD3F5'),.06)
    ball(.7,-.24,2.65,.24,GLOWO,(1,.25,1)); 
    extrude([(-1.25,-.85),(1.25,-.85),(1.25,-.45),(.65,.1),(.15,-.35),(-.5,.5),(-1.25,-.35)],.03,TEAL,(0,-.27,2.15),bev=.02)
    cyl(1.95,-.8,.4,.33,.75,ORANGE,parent=False)
    for a,m in((-.25,RED),(.05,BLUE),(.3,GREEN)): cyl(1.95+a*.9,-.8,1.05,.05,.9,CREAM,(0,a,0),parent=False); ball(1.95+a*2.1,-.8,1.55,.13,m,(1,1,1.6),False)
def megaphone():
    cyl(.3,0,2.0,.42,1.9,ORANGE,(0,-math.pi/2+.0,0),r2=1.15); 
    torus(-.72,0,2.0,1.12,.13,CREAM,(0,math.pi/2,0)); cyl(-.69,0,2,1.05,.06,DARK,(0,math.pi/2,0)); ball(-.78,0,2,.32,GOLD)
    cyl(1.45,0,2.0,.46,.65,CREAM,(0,math.pi/2,0),bev=.12); box(.85,0,.75,.36,.4,1.9,DARK,.14,(0,-.2,0)); torus(1.0,0,2.75,.35,.08,GOLD,(math.pi/2,0,0))
    ROOT.rotation_euler=(0,math.radians(12),0)
    for k,(z,l) in enumerate(((3.35,.5),(2.45,.65),(1.5,.5))): box(-2.05,-.3,z,l,.15,.15,GOLD,.07,(0,(1-k)*.45,0),False)
globals()[name]()
yaw={'rocket':0,'laptop':-.32,'lock':-.3,'chip':-.35,'toolbox':-.35,'robot':-.28,'easel':-.22,'megaphone':.55}[name]
ROOT.rotation_euler=(ROOT.rotation_euler[0],ROOT.rotation_euler[1],yaw); ROOT.scale=(.92,)*3; ROOT.location=(0,-.2,-.06)
if name!='megaphone':
    for (x,z,s,r) in [(-1.75,4.0,.2,.2),(-1.2,4.3,.13,.5),(1.6,4.15,.17,-.3)]: star(x,z,-.5,s,r)
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); S.collection.objects.link(co); S.camera=co
co.location=(0,-15.5,3.4); tgt=Vector((0,0,2.55)); co.rotation_euler=(tgt-co.location).to_track_quat('-Z','Y').to_euler(); cam.sensor_fit='VERTICAL'; cam.angle=math.radians(29)
S.render.engine='CYCLES'; S.cycles.device='CPU'; S.cycles.samples=samples; S.cycles.use_denoising=True; S.cycles.max_bounces=6
S.render.resolution_x=1080; S.render.resolution_y=1350; S.render.resolution_percentage=scale
S.view_settings.view_transform='Standard'; S.view_settings.exposure=-.1
S.render.image_settings.file_format='PNG'; S.render.filepath=out; bpy.ops.render.render(write_still=True)

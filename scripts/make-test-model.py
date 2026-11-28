"""Dev helper (not part of the app). Requires: pip install ifcopenshell

Generate a small, Revit-like test office building as IFC4.

Usage: python scripts/make-test-model.py <out.ifc> <metric|imperial> [storeys] [bays]

Contents: site/building/storeys, exterior + interior walls with wall types,
slabs, roof slab, columns, doors, windows, spaces; Pset_*Common property sets
and Qto_*BaseQuantities quantity sets in *project units* (like Revit exports).
"""
import sys
import numpy as np
import ifcopenshell
import ifcopenshell.api as api
import ifcopenshell.api.project
import ifcopenshell.api.root as root, ifcopenshell.api.unit as unit, ifcopenshell.api.context as context, ifcopenshell.api.aggregate as aggregate, ifcopenshell.api.spatial as spatial, ifcopenshell.api.geometry as geometry, ifcopenshell.api.pset as pset, ifcopenshell.api.type as ifctype

out = sys.argv[1]
system = sys.argv[2]
storeys_n = int(sys.argv[3]) if len(sys.argv) > 3 else 3
bays = int(sys.argv[4]) if len(sys.argv) > 4 else 4

M_PER_FT = 0.3048
imperial = system == "imperial"

f = api.project.create_file(version="IFC4")
proj = root.create_entity(f, ifc_class="IfcProject", name="Test Office")

if imperial:
    length_u = unit.add_conversion_based_unit(f, name="foot")
    area_u = unit.add_conversion_based_unit(f, name="square foot")
    vol_u = unit.add_conversion_based_unit(f, name="cubic foot")
    unit.assign_unit(f, units=[length_u, area_u, vol_u])
    L = lambda m: m / M_PER_FT              # meters -> project length
    A = lambda m2: m2 / M_PER_FT**2
    V = lambda m3: m3 / M_PER_FT**3
else:
    # Revit metric default: millimetre lengths, m2 areas, m3 volumes
    unit.assign_unit(f, length={"is_metric": True, "raw": "MILLIMETERS"})
    L = lambda m: m * 1000.0
    A = lambda m2: m2
    V = lambda m3: m3

model_ctx = context.add_context(f, context_type="Model")
body = context.add_context(f, context_type="Model", context_identifier="Body",
                           target_view="MODEL_VIEW", parent=model_ctx)

site = root.create_entity(f, ifc_class="IfcSite", name="Default Site")
bldg = root.create_entity(f, ifc_class="IfcBuilding", name="Office Block A")
aggregate.assign_object(f, products=[site], relating_object=proj)
aggregate.assign_object(f, products=[bldg], relating_object=site)

STOREY_H = 3.6
W = 6.0 * bays      # footprint x (m)
D = 14.0            # footprint y (m)
EXT_T, INT_T, SLAB_T = 0.3, 0.1, 0.25

def place(el, x=0.0, y=0.0, z=0.0, rot_deg=0.0):
    m = np.eye(4)
    r = np.radians(rot_deg)
    m[0][0], m[0][1], m[1][0], m[1][1] = np.cos(r), -np.sin(r), np.sin(r), np.cos(r)
    m[0][3], m[1][3], m[2][3] = x, y, z
    geometry.edit_object_placement(f, product=el, matrix=m)

def box(length, thickness, height):
    return geometry.add_wall_representation(f, context=body, length=length,
                                            height=height, thickness=thickness)

def mk_type(cls, name):
    t = root.create_entity(f, ifc_class=cls, name=name)
    return t

ext_wall_t = mk_type("IfcWallType", "Basic Wall:Exterior - Brick on CMU")
int_wall_t = mk_type("IfcWallType", "Basic Wall:Interior - 100mm Partition")
slab_t = mk_type("IfcSlabType", "Floor:Concrete 250mm")
col_t = mk_type("IfcColumnType", "Concrete-Rectangular-Column:400 x 400mm")
door_t = mk_type("IfcDoorType", "Single-Flush:0915 x 2134mm")
win_t = mk_type("IfcWindowType", "Fixed:1200 x 1500mm")

eid = [100000]
def revit_name(type_name):
    eid[0] += 1
    return f"{type_name}:{eid[0]}"

def add_qto(el, name, props):
    q = pset.add_qto(f, product=el, name=name)
    pset.edit_qto(f, qto=q, properties=props)

def add_pset(el, name, props):
    p = pset.add_pset(f, product=el, name=name)
    pset.edit_pset(f, pset=p, properties=props)

storeys = []
for i in range(storeys_n):
    name = "Level %d" % (i + 1)
    s = root.create_entity(f, ifc_class="IfcBuildingStorey", name=name)
    s.Elevation = L(i * STOREY_H)
    place(s, 0, 0, i * STOREY_H)
    aggregate.assign_object(f, products=[s], relating_object=bldg)
    storeys.append(s)
roof = root.create_entity(f, ifc_class="IfcBuildingStorey", name="Roof")
roof.Elevation = L(storeys_n * STOREY_H)
place(roof, 0, 0, storeys_n * STOREY_H)
aggregate.assign_object(f, products=[roof], relating_object=bldg)

# Attribute hack: ifcopenshell entities don't accept new attrs -> use dict
elev = {s.id(): k * STOREY_H for k, s in enumerate(storeys)}
elev[roof.id()] = storeys_n * STOREY_H

def make_slab(storey, z, name_prefix="Floor"):
    s = root.create_entity(f, ifc_class="IfcSlab", name=revit_name(slab_t.Name),
                           predefined_type="FLOOR" if name_prefix == "Floor" else "ROOF")
    s.ObjectType = slab_t.Name
    ifctype.assign_type(f, related_objects=[s], relating_type=slab_t)
    rep = geometry.add_slab_representation(f, context=body, depth=SLAB_T,
                                           polyline=[(0, 0), (W, 0), (W, D), (0, D)])
    geometry.assign_representation(f, product=s, representation=rep)
    m = np.eye(4); m[2][3] = z - SLAB_T
    geometry.edit_object_placement(f, product=s, matrix=m)
    spatial.assign_container(f, products=[s], relating_structure=storey)
    add_pset(s, "Pset_SlabCommon", {"IsExternal": name_prefix != "Floor", "LoadBearing": True})
    add_qto(s, "Qto_SlabBaseQuantities", {
        "Width": L(SLAB_T), "Perimeter": L(2 * (W + D)),
        "GrossArea": A(W * D), "NetArea": A(W * D * 0.97),
        "GrossVolume": V(W * D * SLAB_T), "NetVolume": V(W * D * SLAB_T * 0.97),
    })
    return s

for storey in storeys:
    z = elev[storey.id()]
    h = STOREY_H - SLAB_T
    st = storey
    def wall(wtype, x, y, rot, length, thick, external):
        w = root.create_entity(f, ifc_class="IfcWall", name=revit_name(wtype.Name))
        w.ObjectType = wtype.Name
        ifctype.assign_type(f, related_objects=[w], relating_type=wtype)
        geometry.assign_representation(f, product=w, representation=box(length, thick, h))
        place(w, x, y, z, rot)
        spatial.assign_container(f, products=[w], relating_structure=st)
        add_pset(w, "Pset_WallCommon", {
            "IsExternal": external, "LoadBearing": external,
            "FireRating": "2 HR" if external else "1 HR",
        })
        side = length * h
        add_qto(w, "Qto_WallBaseQuantities", {
            "Length": L(length), "Height": L(h), "Width": L(thick),
            "GrossSideArea": A(side), "NetSideArea": A(side * (0.8 if external else 0.95)),
            "GrossVolume": V(side * thick), "NetVolume": V(side * thick * (0.8 if external else 0.95)),
        })
        return w

    make_slab(storey, z)
    # exterior walls (one per bay on long sides for realism)
    for b in range(bays):
        wall(ext_wall_t, b * 6.0, 0, 0, 6.0, EXT_T, True)
        wall(ext_wall_t, (b + 1) * 6.0, D, 180, 6.0, EXT_T, True)
    wall(ext_wall_t, W, 0, 90, D, EXT_T, True)
    wall(ext_wall_t, 0, D, 270, D, EXT_T, True)
    # corridor walls + partitions
    wall(int_wall_t, 0, 6.0, 0, W, INT_T, False)
    wall(int_wall_t, 0, 8.0, 0, W, INT_T, False)
    for b in range(1, bays):
        wall(int_wall_t, b * 6.0, 0, 90, 6.0, INT_T, False)
        wall(int_wall_t, b * 6.0, 8.0, 90, 6.0, INT_T, False)
    # columns at bay lines
    for b in range(bays + 1):
        for yy in (0.0, D):
            c = root.create_entity(f, ifc_class="IfcColumn", name=revit_name(col_t.Name))
            c.ObjectType = col_t.Name
            ifctype.assign_type(f, related_objects=[c], relating_type=col_t)
            geometry.assign_representation(f, product=c, representation=box(0.4, 0.4, h))
            place(c, b * 6.0 - 0.2 if b else 0.0, yy - 0.2 if yy else 0.0, z, 0)
            spatial.assign_container(f, products=[c], relating_structure=storey)
            add_qto(c, "Qto_ColumnBaseQuantities", {
                "Length": L(h), "CrossSectionArea": A(0.16),
                "GrossVolume": V(0.16 * h), "NetVolume": V(0.16 * h),
            })
    # doors into offices from corridor + windows on facade + spaces
    for b in range(bays):
        for (yy, label) in ((6.0, "A"), (8.0, "B")):
            d = root.create_entity(f, ifc_class="IfcDoor", name=revit_name(door_t.Name))
            d.ObjectType = door_t.Name
            d.OverallWidth, d.OverallHeight = L(0.915), L(2.134)
            ifctype.assign_type(f, related_objects=[d], relating_type=door_t)
            geometry.assign_representation(f, product=d, representation=box(0.915, 0.12, 2.134))
            place(d, b * 6.0 + 2.5, yy - 0.01, z, 0)
            spatial.assign_container(f, products=[d], relating_structure=storey)
            add_pset(d, "Pset_DoorCommon", {"FireRating": "45 MIN", "IsExternal": False})
            add_qto(d, "Qto_DoorBaseQuantities", {
                "Width": L(0.915), "Height": L(2.134), "Area": A(0.915 * 2.134)})
        for yy in (0.0, D):
            wn = root.create_entity(f, ifc_class="IfcWindow", name=revit_name(win_t.Name))
            wn.ObjectType = win_t.Name
            wn.OverallWidth, wn.OverallHeight = L(1.2), L(1.5)
            ifctype.assign_type(f, related_objects=[wn], relating_type=win_t)
            geometry.assign_representation(f, product=wn, representation=box(1.2, 0.34, 1.5))
            place(wn, b * 6.0 + 2.4, yy - 0.02 if yy == 0 else yy - 0.32, z + 0.9, 0)
            spatial.assign_container(f, products=[wn], relating_structure=storey)
            add_pset(wn, "Pset_WindowCommon", {"IsExternal": True, "ThermalTransmittance": 1.4})
            add_qto(wn, "Qto_WindowBaseQuantities", {
                "Width": L(1.2), "Height": L(1.5), "Area": A(1.8)})
        for (y0, y1, label) in ((0.0, 6.0, "South"), (8.0, D, "North")):
            sp = root.create_entity(f, ifc_class="IfcSpace",
                                    name="%d%02d" % (storeys.index(storey) + 1, b * 2 + (1 if label == "South" else 2)))
            sp.LongName = "Office %s %d" % (label, b + 1)
            rep = geometry.add_slab_representation(f, context=body, depth=h,
                                                   polyline=[(0, 0), (6.0, 0), (6.0, y1 - y0), (0, y1 - y0)])
            geometry.assign_representation(f, product=sp, representation=rep)
            m = np.eye(4); m[0][3] = b * 6.0; m[1][3] = y0; m[2][3] = z + h
            geometry.edit_object_placement(f, product=sp, matrix=m)
            aggregate.assign_object(f, products=[sp], relating_object=storey)
            add_qto(sp, "Qto_SpaceBaseQuantities", {
                "NetFloorArea": A(6.0 * (y1 - y0)), "Height": L(h)})

make_slab(roof, elev[roof.id()], name_prefix="Roof")

f.write(out)
print("wrote", out, "entities:", len(list(f)))

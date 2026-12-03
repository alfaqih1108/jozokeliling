import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { buildSampleEmvcoQris } from "../src/lib/qris";
import { PERMISSIONS } from "../src/lib/permissions";
import { getOperationalDateWib, parseVariants } from "../src/lib/format";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding JOZO COFFEE ROASTER (SISTEM JOLING) database...");

  // 1. Seed Roles
  const roleDefs = [
    {
      code: "SUPER_ADMIN",
      name: "Super Admin (C-Level / Owner)",
      description: "Pemilik usaha dengan akses penuh seluruh dashboard, akun, & laporan.",
      permissions: Object.values(PERMISSIONS),
      requiredIdentityFields: ["fullName", "phone"],
      isSystemRole: true,
    },
    {
      code: "HRD",
      name: "HRD",
      description: "Mengelola SDM, tambah role operasional, ID Gerobak, & generate ID Driver.",
      permissions: [
        PERMISSIONS.HRD_MANAGE,
        PERMISSIONS.ROLES_MANAGE,
        PERMISSIONS.CARTS_MANAGE,
        PERMISSIONS.TRACKING_VIEW,
      ],
      requiredIdentityFields: ["fullName", "nik", "phone", "address", "joinDate"],
      isSystemRole: true,
    },
    {
      code: "FINANCE",
      name: "Finance & Admin Ops",
      description: "Mengelola 1 Driver = 1 QRIS, produk/harga, serta rekonsiliasi keuangan.",
      permissions: [
        PERMISSIONS.QRIS_MANAGE,
        PERMISSIONS.FINANCE_VIEW,
        PERMISSIONS.PRODUCTS_MANAGE,
        PERMISSIONS.DASHBOARD_VIEW,
      ],
      requiredIdentityFields: ["fullName", "nik", "phone", "joinDate"],
      isSystemRole: true,
    },
    {
      code: "SUPERVISOR",
      name: "Supervisor Lapangan",
      description: "Memantau aktivitas shift, pergerakan gerobak live, stok, dan performa tim.",
      permissions: [
        PERMISSIONS.DASHBOARD_VIEW,
        PERMISSIONS.TRACKING_VIEW,
        PERMISSIONS.CARTS_MANAGE,
        PERMISSIONS.STOCK_MANAGE,
      ],
      requiredIdentityFields: ["fullName", "phone", "assignedArea"],
      isSystemRole: true,
    },
    {
      code: "KITCHEN",
      name: "Kitchen / Produksi",
      description: "Mengisi dan memantau stok harian tiap varian menu per gerobak.",
      permissions: [
        PERMISSIONS.STOCK_MANAGE,
        PERMISSIONS.PRODUCTS_MANAGE,
      ],
      requiredIdentityFields: ["fullName", "phone", "joinDate"],
      isSystemRole: true,
    },
    {
      code: "DRIVER",
      name: "Penjual / Driver",
      description: "Operator gerobak kopi keliling dengan aplikasi POS & QRIS unik pribadi.",
      permissions: [PERMISSIONS.POS_ACCESS],
      requiredIdentityFields: [
        "fullName",
        "nik",
        "phone",
        "address",
        "joinDate",
        "assignedArea",
        "cartId",
        "dailyTarget",
      ],
      isSystemRole: true,
    },
  ];

  const rolesMap: Record<string, string> = {};
  for (const r of roleDefs) {
    const saved = await prisma.role.upsert({
      where: { code: r.code },
      update: {
        name: r.name,
        description: r.description,
        permissions: JSON.stringify(r.permissions),
        requiredIdentityFields: JSON.stringify(r.requiredIdentityFields),
        isSystemRole: r.isSystemRole,
      },
      create: {
        code: r.code,
        name: r.name,
        description: r.description,
        permissions: JSON.stringify(r.permissions),
        requiredIdentityFields: JSON.stringify(r.requiredIdentityFields),
        isSystemRole: r.isSystemRole,
      },
    });
    rolesMap[r.code] = saved.id;
  }

  // 2. Seed Master Gerobak (Carts)
  const cartsData = [
    {
      cartCode: "GRB-001",
      cartName: "Gerobak Listrik Jozo 01",
      plateOrSerial: "JL-E-2026-001",
      gpsDeviceId: "GPS-DEV-001",
      condition: "IN_USE",
      notes: "Unit gerobak listrik rute Sudirman - Dukuh Atas",
    },
    {
      cartCode: "GRB-002",
      cartName: "Gerobak Listrik Jozo 02",
      plateOrSerial: "JL-E-2026-002",
      gpsDeviceId: "GPS-DEV-002",
      condition: "IN_USE",
      notes: "Unit gerobak listrik rute Kuningan - Setiabudi",
    },
    {
      cartCode: "GRB-003",
      cartName: "Gerobak Sepeda Jozo 03",
      plateOrSerial: "JL-B-2026-003",
      gpsDeviceId: "GPS-DEV-003",
      condition: "IN_USE",
      notes: "Unit gerobak sepeda rute Blok M - Senopati",
    },
    {
      cartCode: "GRB-004",
      cartName: "Gerobak Cadangan Jozo 04",
      plateOrSerial: "JL-E-2026-004",
      gpsDeviceId: "GPS-DEV-004",
      condition: "READY",
      notes: "Siap pakai untuk driver baru",
    },
  ];

  const cartsMap: Record<string, string> = {};
  for (const c of cartsData) {
    const saved = await prisma.cart.upsert({
      where: { cartCode: c.cartCode },
      update: c,
      create: c,
    });
    cartsMap[c.cartCode] = saved.id;
  }

  // 3. Seed 1-to-1 Unique QRIS Profiles (1 Driver = 1 QRIS berbeda)
  const qrisDefs = [
    {
      label: "QRIS-JOZO-01",
      merchantName: "JOZO JOLING - BUDI",
      nmid: "ID1026000101",
      qrisStaticPayload: buildSampleEmvcoQris({
        merchantName: "JOZO JOLING - BUDI",
        nmid: "1026000101",
      }),
      mode: "EMVCO_PAYLOAD",
      isActive: true,
    },
    {
      label: "QRIS-JOZO-02",
      merchantName: "JOZO JOLING - ANDI",
      nmid: "ID1026000202",
      qrisStaticPayload: buildSampleEmvcoQris({
        merchantName: "JOZO JOLING - ANDI",
        nmid: "1026000202",
      }),
      mode: "EMVCO_PAYLOAD",
      isActive: true,
    },
    {
      label: "QRIS-JOZO-03",
      merchantName: "JOZO JOLING - SARI",
      nmid: "ID1026000303",
      qrisStaticPayload: buildSampleEmvcoQris({
        merchantName: "JOZO JOLING - SARI",
        nmid: "1026000303",
      }),
      mode: "EMVCO_PAYLOAD",
      isActive: true,
    },
    {
      label: "QRIS-JOZO-04",
      merchantName: "JOZO JOLING - CADANGAN",
      nmid: "ID1026000404",
      qrisStaticPayload: buildSampleEmvcoQris({
        merchantName: "JOZO JOLING - CADANGAN",
        nmid: "1026000404",
      }),
      mode: "EMVCO_PAYLOAD",
      isActive: true,
    },
  ];

  const qrisMap: Record<string, string> = {};
  for (const q of qrisDefs) {
    const saved = await prisma.qrisProfile.upsert({
      where: { label: q.label },
      update: q,
      create: q,
    });
    qrisMap[q.label] = saved.id;
  }

  // 4. Seed Users & Driver Profiles
  const ownerPass = await bcrypt.hash("JozoOwner2026!", 10);
  const hrdPass = await bcrypt.hash("JozoHrd2026!", 10);
  const financePass = await bcrypt.hash("JozoFinance2026!", 10);
  const spvPass = await bcrypt.hash("JozoSpv2026!", 10);
  const driverPass = await bcrypt.hash("Driver123!", 10);

  await prisma.user.upsert({
    where: { username: "owner" },
    update: {},
    create: {
      username: "owner",
      passwordHash: ownerPass,
      fullName: "Muhammad Jozo (Owner)",
      phone: "08111000100",
      roleId: rolesMap.SUPER_ADMIN,
      status: "ACTIVE",
      joinDate: new Date("2026-01-01"),
    },
  });

  await prisma.user.upsert({
    where: { username: "hrd" },
    update: {},
    create: {
      username: "hrd",
      passwordHash: hrdPass,
      fullName: "Rina Kartika (HRD)",
      nik: "3174011204950002",
      phone: "081288002211",
      address: "Jakarta Selatan",
      roleId: rolesMap.HRD,
      status: "ACTIVE",
      joinDate: new Date("2026-01-10"),
    },
  });

  await prisma.user.upsert({
    where: { username: "finance" },
    update: {},
    create: {
      username: "finance",
      passwordHash: financePass,
      fullName: "Dimas Saputra (Finance)",
      nik: "3174010508930005",
      phone: "081299003344",
      roleId: rolesMap.FINANCE,
      status: "ACTIVE",
      joinDate: new Date("2026-01-12"),
    },
  });

  await prisma.user.upsert({
    where: { username: "supervisor" },
    update: {},
    create: {
      username: "supervisor",
      passwordHash: spvPass,
      fullName: "Hendra Wijaya (Korlap)",
      phone: "081377004455",
      roleId: rolesMap.SUPERVISOR,
      status: "ACTIVE",
      joinDate: new Date("2026-02-01"),
    },
  });

  const kitchenPass = await bcrypt.hash("JozoKitchen2026!", 10);
  await prisma.user.upsert({
    where: { username: "kitchen" },
    update: {},
    create: {
      username: "kitchen",
      passwordHash: kitchenPass,
      fullName: "Bagus Pratama (Kitchen)",
      phone: "081388005566",
      roleId: rolesMap.KITCHEN,
      status: "ACTIVE",
      joinDate: new Date("2026-02-05"),
    },
  });

  const driversSeed = [
    {
      username: "driver1",
      fullName: "Budi Santoso",
      nik: "3171031506980001",
      phone: "085611223344",
      address: "Jl. Karet Tengsin No. 12, Jakarta Pusat",
      driverCode: "JLG-DRV-001",
      cartId: cartsMap["GRB-001"],
      qrisProfileId: qrisMap["QRIS-JOZO-01"],
      assignedArea: "Sudirman - Dukuh Atas",
      dailyTarget: 650000,
    },
    {
      username: "driver2",
      fullName: "Andi Pratama",
      nik: "3174022003990004",
      phone: "085722334455",
      address: "Jl. Setiabudi Tengah No. 8, Jakarta Selatan",
      driverCode: "JLG-DRV-002",
      cartId: cartsMap["GRB-002"],
      qrisProfileId: qrisMap["QRIS-JOZO-02"],
      assignedArea: "Kuningan - Rasuna Said",
      dailyTarget: 600000,
    },
    {
      username: "driver3",
      fullName: "Sari Wulandari",
      nik: "3174055109000003",
      phone: "085833445566",
      address: "Jl. Melawai Raya No. 24, Jakarta Selatan",
      driverCode: "JLG-DRV-003",
      cartId: cartsMap["GRB-003"],
      qrisProfileId: qrisMap["QRIS-JOZO-03"],
      assignedArea: "Blok M - Senopati",
      dailyTarget: 550000,
    },
  ];

  const driverRecords: {
    userId: string;
    driverProfileId: string;
    cartId: string;
    qrisProfileId: string;
    qrisPayload: string;
    driverCode: string;
  }[] = [];

  for (const d of driversSeed) {
    const user = await prisma.user.upsert({
      where: { username: d.username },
      update: {},
      create: {
        username: d.username,
        passwordHash: driverPass,
        fullName: d.fullName,
        nik: d.nik,
        phone: d.phone,
        address: d.address,
        joinDate: new Date("2026-03-01"),
        roleId: rolesMap.DRIVER,
        status: "ACTIVE",
      },
    });

    const profile = await prisma.driverProfile.upsert({
      where: { userId: user.id },
      update: {},
      create: {
        userId: user.id,
        driverCode: d.driverCode,
        cartId: d.cartId,
        qrisProfileId: d.qrisProfileId,
        assignedArea: d.assignedArea,
        dailyTarget: d.dailyTarget,
      },
    });

    const qris = await prisma.qrisProfile.findUniqueOrThrow({
      where: { id: d.qrisProfileId },
    });

    driverRecords.push({
      userId: user.id,
      driverProfileId: profile.id,
      cartId: d.cartId,
      qrisProfileId: d.qrisProfileId,
      qrisPayload: qris.qrisStaticPayload || "",
      driverCode: d.driverCode,
    });
  }

  // 5. Seed Menu Products (with Images & Prices)
  const existingProductCount = await prisma.product.count();
  if (existingProductCount === 0) {
    await prisma.product.createMany({
      data: [
        {
          name: "Jozo Kopi Susu Gula Aren",
          category: "Kopi Susu",
          description: "Espresso house blend JOZO dengan susu creamy & gula aren asli.",
          price: 15000,
          imageUrl: "/menu/kopi-susu-gula-aren.svg",
          variantsJson: JSON.stringify({ temps: ["Ice", "Hot"], sugars: ["Normal", "Less Sugar", "No Sugar"] }),
          isAvailable: true,
          sortOrder: 1,
        },
        {
          name: "Jozo Classic Americano",
          category: "Black Coffee",
          description: "Double shot Arabika pilihan, rasa bersih & segar.",
          price: 12000,
          imageUrl: "/menu/americano-ice.svg",
          variantsJson: JSON.stringify({ temps: ["Ice", "Hot"], sugars: ["No Sugar", "Normal"] }),
          isAvailable: true,
          sortOrder: 2,
        },
        {
          name: "Salted Caramel Macchiato",
          category: "Kopi Susu",
          description: "Latte lembut dengan saus karamel gurih khas Jozo Roaster.",
          price: 18000,
          imageUrl: "/menu/caramel-macchiato.svg",
          variantsJson: JSON.stringify({ temps: ["Ice", "Hot"], sugars: ["Normal", "Less Sugar"] }),
          isAvailable: true,
          sortOrder: 3,
        },
        {
          name: "Jozo Espresso Tonic",
          category: "Signature",
          description: "Kesegaran tonic berpadu espresso citrusy untuk siang hari.",
          price: 18000,
          imageUrl: "/menu/espresso-tonic.svg",
          variantsJson: JSON.stringify({ temps: ["Ice"], sugars: ["Normal", "Less Sugar"] }),
          isAvailable: true,
          sortOrder: 4,
        },
        {
          name: "Uji Matcha Latte",
          category: "Non-Coffee",
          description: "Matcha Jepang autentik dengan susu segar.",
          price: 17000,
          imageUrl: "/menu/matcha-latte.svg",
          variantsJson: JSON.stringify({ temps: ["Ice", "Hot"], sugars: ["Normal", "Less Sugar"] }),
          isAvailable: true,
          sortOrder: 5,
        },
        {
          name: "Belgian Classic Chocolate",
          category: "Non-Coffee",
          description: "Cokelat pekat premium cocok dinikmati dingin maupun hangat.",
          price: 16000,
          imageUrl: "/menu/chocolate-classic.svg",
          variantsJson: JSON.stringify({ temps: ["Ice", "Hot"], sugars: ["Normal", "Less Sugar"] }),
          isAvailable: true,
          sortOrder: 6,
        },
        {
          name: "French Butter Croissant",
          category: "Snack",
          description: "Pastry renyah berlapis mentega hangat teman ngopi.",
          price: 14000,
          imageUrl: "/menu/croissant-butter.svg",
          variantsJson: JSON.stringify({ temps: ["Hangat"], sugars: [] }),
          isAvailable: true,
          sortOrder: 7,
        },
        {
          name: "Choco Chip Banana Bread",
          category: "Snack",
          description: "Roti pisang lembut dengan taburan choco chip.",
          price: 12000,
          imageUrl: "/menu/banana-bread.svg",
          variantsJson: JSON.stringify({ temps: ["Normal"], sugars: [] }),
          isAvailable: true,
          sortOrder: 8,
        },
      ],
    });
  }

  const products = await prisma.product.findMany({ orderBy: { sortOrder: "asc" } });

  // 5b. Seed Daily Cart Stock for Today (WIB) per Variant
  const todayStr = getOperationalDateWib();
  for (const drv of driverRecords) {
    for (const prod of products) {
      const variants = parseVariants(prod.variantsJson);
      const keys = variants.temps.length > 0 ? variants.temps : ["ALL"];
      for (const vk of keys) {
        const qty = vk === "Ice" ? 25 : vk === "Hot" ? 12 : 18;
        await prisma.cartDailyStock.upsert({
          where: {
            stockDate_cartId_productId_variantKey: {
              stockDate: todayStr,
              cartId: drv.cartId,
              productId: prod.id,
              variantKey: vk,
            },
          },
          update: {},
          create: {
            stockDate: todayStr,
            cartId: drv.cartId,
            productId: prod.id,
            variantKey: vk,
            initialQty: qty,
            remainingQty: qty,
            updatedBy: "Bagus Pratama (Kitchen)",
          },
        });
      }
    }
  }

  // 6. Seed Sample Shifts, Orders & GPS LocationLogs if none exist
  const existingOrderCount = await prisma.order.count();
  if (existingOrderCount === 0 && products.length >= 4) {
    const now = new Date();
    const routes = [
      // Driver 1: Sudirman - Dukuh Atas
      [
        { lat: -6.2088, lng: 106.8226 },
        { lat: -6.2062, lng: 106.8229 },
        { lat: -6.2036, lng: 106.8232 },
        { lat: -6.2015, lng: 106.8235 },
      ],
      // Driver 2: Kuningan - Rasuna Said
      [
        { lat: -6.2241, lng: 106.8322 },
        { lat: -6.2210, lng: 106.8328 },
        { lat: -6.2185, lng: 106.8315 },
        { lat: -6.2158, lng: 106.8305 },
      ],
      // Driver 3: Blok M - Senopati
      [
        { lat: -6.2442, lng: 106.7991 },
        { lat: -6.2412, lng: 106.8035 },
        { lat: -6.2384, lng: 106.8072 },
        { lat: -6.2345, lng: 106.8105 },
      ],
    ];

    for (let dIdx = 0; dIdx < driverRecords.length; dIdx++) {
      const drv = driverRecords[dIdx];
      const route = routes[dIdx];

      const shiftStart = new Date(now.getTime() - 4 * 60 * 60 * 1000);
      const shift = await prisma.shift.create({
        data: {
          driverUserId: drv.userId,
          cartId: drv.cartId,
          startedAt: shiftStart,
          openingCash: 100000,
          status: "OPEN",
        },
      });

      // Seed GPS breadcrumbs for this shift
      for (let pIdx = 0; pIdx < route.length; pIdx++) {
        await prisma.locationLog.create({
          data: {
            userId: drv.userId,
            cartId: drv.cartId,
            shiftId: shift.id,
            source: "WEB_POS",
            latitude: route[pIdx].lat,
            longitude: route[pIdx].lng,
            accuracyMeters: 12,
            speedMps: pIdx === route.length - 1 ? 0.3 : 2.1,
            recordedAt: new Date(shiftStart.getTime() + pIdx * 45 * 60 * 1000),
          },
        });
      }

      // Create 4 orders across today & yesterday for dashboard trends
      for (let oIdx = 0; oIdx < 4; oIdx++) {
        const p1 = products[(dIdx + oIdx) % products.length];
        const p2 = products[(dIdx + oIdx + 2) % products.length];
        const qty1 = (oIdx % 2) + 1;
        const qty2 = 1;
        const subtotal = p1.price * qty1 + p2.price * qty2;
        const paymentMethod = oIdx === 3 ? "CASH" : "QRIS";
        const coord = route[oIdx % route.length];
        const orderTime = new Date(now.getTime() - (3 - oIdx) * 50 * 60 * 1000);

        const wibCompactDate = getOperationalDateWib(orderTime)
          .slice(2)
          .replace(/-/g, "");

        await prisma.order.create({
          data: {
            orderNumber: `JLG-${wibCompactDate}-${dIdx + 1}${oIdx + 1}`,
            shiftId: shift.id,
            driverProfileId: drv.driverProfileId,
            qrisProfileId: paymentMethod === "QRIS" ? drv.qrisProfileId : null,
            subtotal,
            discount: 0,
            totalAmount: subtotal,
            paymentMethod,
            paymentStatus: "PAID",
            cashReceived: paymentMethod === "CASH" ? 50000 : null,
            cashChange: paymentMethod === "CASH" ? 50000 - subtotal : null,
            orderLat: coord.lat,
            orderLng: coord.lng,
            paidAt: orderTime,
            createdAt: orderTime,
            items: {
              create: [
                {
                  productId: p1.id,
                  productNameSnapshot: p1.name,
                  variantNotes: "Ice • Normal Sugar",
                  quantity: qty1,
                  unitPrice: p1.price,
                  lineTotal: p1.price * qty1,
                },
                {
                  productId: p2.id,
                  productNameSnapshot: p2.name,
                  variantNotes: "Ice • Less Sugar",
                  quantity: qty2,
                  unitPrice: p2.price,
                  lineTotal: p2.price * qty2,
                },
              ],
            },
          },
        });
        await prisma.cartDailyStock.updateMany({
          where: {
            stockDate: getOperationalDateWib(orderTime),
            cartId: drv.cartId,
            productId: p1.id,
            variantKey: "Ice",
          },
          data: { remainingQty: { decrement: qty1 } },
        });
        await prisma.cartDailyStock.updateMany({
          where: {
            stockDate: getOperationalDateWib(orderTime),
            cartId: drv.cartId,
            productId: p2.id,
            variantKey: "Ice",
          },
          data: { remainingQty: { decrement: qty2 } },
        });
      }
    }
  }

  console.log("Seed completed successfully!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

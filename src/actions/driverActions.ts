'use server'

import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";

// Günün Onaylanan ve Tamamlanan Yolcu Listesini Getir
export async function getTodayDriverReservations() {
  try {
    // 1. Türkiye saatine göre bugünün "YYYY-MM-DD" tarihini net olarak al
    const trDateStr = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Istanbul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date()); // Örn: "2026-11-28"

    // 2. Türkiye saatiyle günün tam başlangıcı (00:00:00 +03:00) ve bitişi (23:59:59 +03:00)
    // Not: Kayıtlar UTC 00:00 olarak atıldıysa (new Date("2026-11-28")), 
    // hem UTC gece yarısını hem TR gün başlangıcını kapsayacak güvenli aralığı alıyoruz:
    const startOfDay = new Date(`${trDateStr}T00:00:00.000Z`);
    const endOfDay = new Date(`${trDateStr}T23:59:59.999Z`);

    const reservations = await db.reservation.findMany({
      where: {
        date: {
          gte: startOfDay,
          lte: endOfDay,
        },
        status: {
          in: ["CONFIRMED", "COMPLETED", "NO_SHOW"], // Sadece yöneticinin onayladığı veya tamamlananlar
        },
      },
      include: {
        user: {
          select: {
            name: true,
            phone: true,
          },
        },
      },
      orderBy: [
        { time: "asc" },      // Önce sefer saatine göre (08:30 -> 12:00 -> 17:30)
        { createdAt: "asc" }, // Aynı saatteyse ilk talep oluşturana göre sırala
      ],
    });

    return reservations;
  } catch (error) {
    console.error("Şoför verileri çekme hatası:", error);
    return [];
  }
}

// Yolcuyu Tamamlandı (Bindi) Olarak İşaretle
export async function markAsCompleted(reservationId: string) {
  try {
    await db.reservation.update({
      where: { id: reservationId },
      data: { status: "COMPLETED" },
    });

    revalidatePath("/sofor");
    return { success: true };
  } catch (error) {
    console.error("Durum güncelleme hatası:", error);
    return { error: "İşlem sırasında bir hata oluştu." };
  }
}
// Yolcunun servise binmediğini işaretle (NO_SHOW)
export async function markAsNoShow(reservationId: string) {
  try {
    await db.reservation.update({
      where: { id: reservationId },
      data: { status: "NO_SHOW" },
    });

    revalidatePath("/sofor");
    revalidatePath("/admin");
    revalidatePath("/musteri");
    revalidatePath("/sorgula");
    return { success: true };
  } catch (error) {
    console.error("Binmedi işaretleme hatası:", error);
    return { error: "İşlem gerçekleştirilemedi." };
  }
}
// Şoförün yanlışlıkla işaretlediği durumu geri alması (Tekrar CONFIRMED yap)
export async function revertDriverStatus(reservationId: string) {
  try {
    await db.reservation.update({
      where: { id: reservationId },
      data: { status: "CONFIRMED" },
    });

    revalidatePath("/sofor");
    revalidatePath("/admin");
    revalidatePath("/musteri");
    revalidatePath("/sorgula");
    return { success: true };
  } catch (error) {
    console.error("Durum geri alma hatası:", error);
    return { error: "Durum geri alınamadı." };
  }
}
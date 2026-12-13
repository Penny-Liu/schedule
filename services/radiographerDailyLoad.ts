import {SYSTEM_OFF,StationDefault,SPECIAL_ROLES,type Shift,type User} from "../types";
import {uniqueDailyShifts} from "./radiographerConcurrentStations";
import {isUserOnEmploymentPause} from "./utils";
import {calculateBmdSlots} from "./radiographerSlotCalculations";

export const isUserLearningStationOnDate = (
  user: User | undefined | null,
  station: string,
  date: string,
): boolean => {
  if (!user || !user.learningCapabilities) return false;
  return user.learningCapabilities.some((cap) => {
    if (!station.includes(cap)) return false;
    if (
      user.learningSchedules &&
      user.learningSchedules[cap] &&
      date > user.learningSchedules[cap]
    )
      return false;
    return true;
  });
};


export const calculateDailyLoadRate = (
  targetDate: string,
  location: "beitou" | "dazhi",
  shifts: Shift[],
  users: User[],
  stats: any,
) => {
  let demandExtra = 0;
  let supplySlots = 0;

  uniqueDailyShifts(shifts, targetDate).forEach((s) => {
    if (s.date !== targetDate) return;
    if (s.station === SYSTEM_OFF || s.station === StationDefault.UNASSIGNED)
      return;

    const u = users.find((user) => user.id === s.userId);
    if (!u || isUserOnEmploymentPause(u, targetDate)) return;
    const isDazhiSupport = s.specialRoles?.includes(
      SPECIAL_ROLES.DAZHI_SUPPORT,
    );
    const isDazhi = s.station.includes("大直") || isDazhiSupport;
    if (
      (location === "dazhi" && !isDazhi) ||
      (location === "beitou" && isDazhi)
    )
      return;

    const isLeader = s.station.includes("場控");
    const isAdmin = s.station === "行政";
    const isLearning =
      s.station.includes("學習") ||
      isUserLearningStationOnDate(u, s.station, targetDate);
    const isRemote = s.station.includes("遠距") || s.station.includes("遠班");
    const isAssistant = s.station.includes("助理");

    if (!isLeader && !isAdmin && !isLearning && !isAssistant) {
      const isBmdStation =
        s.station.toLowerCase().includes("bmd") ||
        s.station.includes("骨密") ||
        s.station.includes("骨質") ||
        (s.specialRoles || []).includes(SPECIAL_ROLES.DUAL_BMD);
      if (isRemote && !isDazhi && !isBmdStation) {
        // 遠班在大直或骨密才算48 slot，不然不算
      } else {
        supplySlots += 48;
      }
    }

    let extra = 0;
    if (
      s.station.includes("輔班") ||
      s.specialRoles.includes(SPECIAL_ROLES.ASSIST)
    )
      extra += 6;
    if (
      s.station.includes("排班") ||
      s.specialRoles.includes(SPECIAL_ROLES.SCHEDULER)
    )
      extra += 9;
    if (s.specialRoles.includes(SPECIAL_ROLES.OPENING)) extra += 12;

    demandExtra += extra;
  });

  const rawDailyStats = stats || {};
  let locStats = {
    mrLargeMale: 0,
    mrLargeFemale: 0,
    mrMedium: 0,
    mrSmall: 0,
    us: 0,
    usHeart: 0,
    ct: 0,
    cta: 0,
    bmd: 0,
    dx: 0,
    mg: 0,
    ctaPostProcessing: 0,
    usThyroid: 0,
    usCca: 0,
    usAbdomen: 0,
    usBreast: 0,
    usPelvic: 0,
    usTotal: 0,
    usFibrosis: 0,
  };

  if (location === "dazhi") {
    locStats.usTotal = rawDailyStats.dazhi_ultrasound || 0;
    locStats.usFibrosis = rawDailyStats.dazhi_ultrasound_fibrosis || 0;
    locStats.usThyroid = rawDailyStats.dazhi_ultrasound_thyroid || 0;
    locStats.usCca = rawDailyStats.dazhi_ultrasound_cca || 0;
    locStats.usAbdomen = rawDailyStats.dazhi_ultrasound_abdomen || 0;
    locStats.usBreast = rawDailyStats.dazhi_ultrasound_breast || 0;
    locStats.usPelvic = rawDailyStats.dazhi_ultrasound_pelvic || 0;

    locStats.us = Math.max(0, locStats.usTotal - locStats.usFibrosis);
    locStats.usHeart = rawDailyStats.dazhi_ultrasound_heart || 0;
    locStats.bmd = rawDailyStats.dazhi_bmd || 0;
    locStats.dx = rawDailyStats.dazhi_dx || 0;
    locStats.mg = rawDailyStats.dazhi_mg || 0;
  } else {
    locStats.mrLargeMale = rawDailyStats.beitou_mr_large_male || 0;
    locStats.mrLargeFemale = rawDailyStats.beitou_mr_large_female || 0;
    locStats.mrMedium = rawDailyStats.beitou_mr_medium || 0;
    locStats.mrSmall = rawDailyStats.beitou_mr_small || 0;

    locStats.usTotal = rawDailyStats.beitou_ultrasound || 0;
    locStats.usFibrosis = rawDailyStats.beitou_ultrasound_fibrosis || 0;
    locStats.usThyroid = rawDailyStats.beitou_ultrasound_thyroid || 0;
    locStats.usCca = rawDailyStats.beitou_ultrasound_cca || 0;
    locStats.usAbdomen = rawDailyStats.beitou_ultrasound_abdomen || 0;
    locStats.usBreast = rawDailyStats.beitou_ultrasound_breast || 0;
    locStats.usPelvic = rawDailyStats.beitou_ultrasound_pelvic || 0;

    locStats.us = Math.max(0, locStats.usTotal - locStats.usFibrosis);
    locStats.usHeart = rawDailyStats.beitou_ultrasound_heart || 0;
    locStats.ct = rawDailyStats.beitou_ct || 0;
    locStats.cta = rawDailyStats.beitou_cta || 0;
    locStats.bmd = rawDailyStats.beitou_bmd || 0;
    locStats.dx = rawDailyStats.beitou_dx || 0;
    locStats.mg = rawDailyStats.beitou_mg || 0;
    locStats.ctaPostProcessing = rawDailyStats.beitou_cta || 0;
  }

  const r = (val: number) => Math.round(val || 0);
  const calcMrSlots = (st: any) =>
    r(
      st.mrLargeMale * 7 +
        st.mrLargeFemale * 9 +
        st.mrMedium * 3 +
        st.mrSmall * 3,
    );

  const calcUsSlots = (st: any) => {
    const knownDetailsCount =
      st.usThyroid + st.usCca + st.usAbdomen + st.usBreast + st.usPelvic;
    const remainingUsCount = Math.max(
      0,
      st.usTotal - knownDetailsCount - st.usFibrosis,
    );
    const knownSlots =
      st.usThyroid * 1 +
      st.usCca * 1 +
      st.usAbdomen * 2 +
      st.usBreast * 2 +
      st.usPelvic * 1;
    return r(knownSlots + remainingUsCount * 2 + st.usHeart * 3);
  };
  const calcCtSlots = (st: any) => r(st.ct * 1 + st.cta * 2);
  const calcBmdSlots = (st: any) => calculateBmdSlots(st.bmd);
  const calcDxSlots = (st: any) => r(st.dx * 0.5);
  const calcMgSlots = (st: any) => r(st.mg * 1);

  const demand =
    calcMrSlots(locStats) +
    calcUsSlots(locStats) +
    calcCtSlots(locStats) +
    locStats.ctaPostProcessing * 5 +
    calcBmdSlots(locStats) +
    calcDxSlots(locStats) +
    calcMgSlots(locStats) +
    demandExtra;

  if (supplySlots === 0)
    return {
      rateStr: demand > 0 ? "100.0% (紅區)" : "0.0% (綠區)",
      color:
        demand > 0
          ? "text-red-600 bg-red-50"
          : "text-emerald-600 bg-emerald-50",
      demand,
      supply: supplySlots,
    };
  const rate = (demand / supplySlots) * 100;
  const rateStr = rate.toFixed(1) + "%";
  if (rate < 75)
    return {
      rateStr: `${rateStr} (綠區)`,
      color: "text-emerald-600 bg-emerald-50",
      demand,
      supply: supplySlots,
      rate,
    };
  if (rate <= 90)
    return {
      rateStr: `${rateStr} (黃區)`,
      color: "text-amber-600 bg-amber-50",
      demand,
      supply: supplySlots,
      rate,
    };
  return {
    rateStr: `${rateStr} (紅區)`,
    color: "text-red-600 bg-red-50",
    demand,
    supply: supplySlots,
    rate,
  };
};

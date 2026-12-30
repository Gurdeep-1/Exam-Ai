import api from './api';

export interface PlatformSettingsData {
  proctor: {
    faceDetection: boolean;
    eyeTracking: boolean;
    tabSwitch: boolean;
    audioMonitoring: boolean;
    copyPaste: boolean;
    autoDisqualify: boolean;
    screenshotBlock: boolean;
  };
  notifications: {
    emailOnFlag: boolean;
    emailOnSubmit: boolean;
    smsAlerts: boolean;
    dashboardPush: boolean;
  };
  delivery?: { email: boolean; sms: boolean };
  institutionName: string;
  defaultPassingMarks: number;
  maxExamDuration: number;
}

export const settingsService = {
  async getSettings(): Promise<PlatformSettingsData> {
    const { data } = await api.get<{ data: PlatformSettingsData }>('/settings');
    return data.data;
  },

  async updateSettings(payload: Partial<PlatformSettingsData>): Promise<PlatformSettingsData> {
    const { data } = await api.put<{ data: PlatformSettingsData }>('/settings', payload);
    return data.data;
  },
};

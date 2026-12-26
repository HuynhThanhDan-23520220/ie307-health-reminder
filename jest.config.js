module.exports = {
  preset: 'jest-expo',
  setupFiles: ['<rootDir>/tests/setup-notifications.js'],
  testMatch: ['**/?(*.)+(spec|test).[jt]s?(x)'],
  // Hàm có directive 'widget' bị Babel biên dịch thành chuỗi để chạy trong runtime riêng;
  // Istanbul chèn biến cov_* vào chuỗi đó sẽ làm widget-layout.test.ts báo biến ngoài danh sách.
  coveragePathIgnorePatterns: ['/node_modules/', 'LittleStepsWidget\\.(android|ios)\\.tsx$'],
  moduleNameMapper: {
    // Jest chạy CommonJS, còn Metro dùng bản ESM của Lucide trên điện thoại.
    '^lucide-react-native/icons/(.*)$': '<rootDir>/node_modules/lucide-react-native/dist/cjs/icons/$1.js',
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@shared/(.*)$': '<rootDir>/shared/$1',
  },
};

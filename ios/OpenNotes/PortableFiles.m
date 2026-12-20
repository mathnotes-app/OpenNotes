#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(PortableFiles, NSObject)

RCT_EXTERN_METHOD(pickFolder:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(pickImport:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(folderInfo:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(forgetFolder:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(driveInfo:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(stat:(NSString *)kind folder:(NSString *)folder path:(NSString *)path resolver:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(writeFile:(NSString *)kind folder:(NSString *)folder path:(NSString *)path source:(NSString *)source resolver:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(moveFile:(NSString *)kind folder:(NSString *)folder from:(NSString *)from to:(NSString *)to size:(nonnull NSNumber *)size modified:(nonnull NSNumber *)modified resolver:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(removeFile:(NSString *)kind folder:(NSString *)folder path:(NSString *)path size:(nonnull NSNumber *)size modified:(nonnull NSNumber *)modified resolver:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(removeEmptyDirectory:(NSString *)kind folder:(NSString *)folder path:(NSString *)path resolver:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(readText:(NSString *)kind folder:(NSString *)folder path:(NSString *)path resolver:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(writeText:(NSString *)kind folder:(NSString *)folder path:(NSString *)path text:(NSString *)text resolver:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(zipCreate:(NSString *)uri resolver:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(zipAddFile:(NSString *)id name:(NSString *)name source:(NSString *)source compress:(BOOL)compress resolver:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(zipAddText:(NSString *)id name:(NSString *)name text:(NSString *)text resolver:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(zipFinish:(NSString *)id resolver:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(zipCancel:(NSString *)id resolver:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(zipList:(NSString *)uri maxEntries:(nonnull NSNumber *)maxEntries resolver:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(zipExtract:(NSString *)uri root:(NSString *)root items:(NSArray *)items maxTotalBytes:(nonnull NSNumber *)maxTotalBytes resolver:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(stagePackage:(NSString *)source stage:(NSString *)stage maxBytes:(nonnull NSNumber *)maxBytes resolver:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)
RCT_EXTERN_METHOD(freeBytes:(NSString *)uri resolver:(RCTPromiseResolveBlock)resolver rejecter:(RCTPromiseRejectBlock)rejecter)

@end

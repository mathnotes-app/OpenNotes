#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(PDFUtilsModule, NSObject)

RCT_EXTERN_METHOD(shareNotebookPdf:(NSString *)fileUri
                  title:(NSString *)title
                  resolver:(RCTPromiseResolveBlock)resolver
                  rejecter:(RCTPromiseRejectBlock)rejecter)

RCT_EXTERN_METHOD(exportWriteProgress:(NSString *)job
                  resolver:(RCTPromiseResolveBlock)resolver
                  rejecter:(RCTPromiseRejectBlock)rejecter)

RCT_EXTERN_METHOD(exportBookPages:(NSString *)fileUri
                  count:(NSInteger)count
                  indices:(NSArray *)indices
                  replacements:(NSString * _Nullable)replacements
                  job:(NSString *)job
                  resolver:(RCTPromiseResolveBlock)resolver
                  rejecter:(RCTPromiseRejectBlock)rejecter)

RCT_EXTERN_METHOD(preparePdfForRendering:(NSString *)fileUri
                  resolver:(RCTPromiseResolveBlock)resolver
                  rejecter:(RCTPromiseRejectBlock)rejecter)

RCT_EXTERN_METHOD(readImageForThumbnail:(NSString *)fileUri
                  resolver:(RCTPromiseResolveBlock)resolver
                  rejecter:(RCTPromiseRejectBlock)rejecter)

RCT_EXTERN_METHOD(getPageCount:(NSString *)filePath
                  resolver:(RCTPromiseResolveBlock)resolver
                  rejecter:(RCTPromiseRejectBlock)rejecter)

RCT_EXTERN_METHOD(getPageSizes:(NSString *)filePath
                  resolver:(RCTPromiseResolveBlock)resolver
                  rejecter:(RCTPromiseRejectBlock)rejecter)

RCT_EXTERN_METHOD(copySecurityScopedFileToTmp:(NSString *)sourceUrl
                  resolver:(RCTPromiseResolveBlock)resolver
                  rejecter:(RCTPromiseRejectBlock)rejecter)

RCT_EXTERN_METHOD(getPageCountFromBase64:(NSString *)base64Data
                  resolver:(RCTPromiseResolveBlock)resolver
                  rejecter:(RCTPromiseRejectBlock)rejecter)

RCT_EXTERN_METHOD(mergePdfFiles:(NSArray<NSString *> *)fileUris
                  resolver:(RCTPromiseResolveBlock)resolver
                  rejecter:(RCTPromiseRejectBlock)rejecter)

@end

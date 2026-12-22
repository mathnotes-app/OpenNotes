#import <UIKit/UIKit.h>

void SendCanvasTaps(CGPoint center, NSInteger taps, NSInteger fingers,
                    void (^_Nonnull completion)(BOOL, NSError *_Nullable));

#import "CanvasTouches.h"

// UI-test runner only. XCTest's element tap API treats a transparent window
// as an obstruction. Send the same simultaneous touches at known page points
// through the runner, without calling any app gesture or history handlers.
@interface NSObject (CanvasTouchRunner)
+ (id)sharedSession;
- (id)initWithName:(NSString *)name interfaceOrientation:(UIInterfaceOrientation)orientation;
- (id)initForTouchAtPoint:(CGPoint)point offset:(NSTimeInterval)offset;
- (void)liftUpAtOffset:(NSTimeInterval)offset;
- (void)addPointerEventPath:(id)path;
- (void)synthesizeEvent:(id)event completion:(void (^)(BOOL, NSError *))completion;
@end

void SendCanvasTaps(CGPoint center, NSInteger taps, NSInteger fingers,
                    void (^completion)(BOOL, NSError *)) {
  Class runner = NSClassFromString(@"XCTRunnerDaemonSession");
  Class record = NSClassFromString(@"XCSynthesizedEventRecord");
  Class touch = NSClassFromString(@"XCPointerEventPath");
  if (![runner respondsToSelector:@selector(sharedSession)] ||
      ![runner instancesRespondToSelector:@selector(synthesizeEvent:completion:)] ||
      ![record instancesRespondToSelector:@selector(initWithName:interfaceOrientation:)] ||
      ![record instancesRespondToSelector:@selector(addPointerEventPath:)] ||
      ![touch instancesRespondToSelector:@selector(initForTouchAtPoint:offset:)] ||
      ![touch instancesRespondToSelector:@selector(liftUpAtOffset:)]) {
    completion(NO, [NSError errorWithDomain:@"CanvasTouches" code:1 userInfo:@{
      NSLocalizedDescriptionKey: @"This XCTest runner cannot synthesize simultaneous touches"
    }]);
    return;
  }
  id event = [[record alloc] initWithName:@"Canvas taps" interfaceOrientation:UIInterfaceOrientationPortrait];
  for (NSInteger tap = 0; tap < taps; tap++) {
    NSTimeInterval start = tap * 0.17;
    for (NSInteger finger = 0; finger < fingers; finger++) {
      CGFloat x = center.x + (finger - (fingers - 1) / 2.0) * 44;
      id path = [[touch alloc] initForTouchAtPoint:CGPointMake(x, center.y) offset:start];
      [path liftUpAtOffset:start + 0.06];
      [event addPointerEventPath:path];
    }
  }
  [[runner sharedSession] synthesizeEvent:event completion:completion];
}
